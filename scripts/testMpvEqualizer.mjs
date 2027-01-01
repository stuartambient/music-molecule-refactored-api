import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { Buffer } from 'node:buffer';
import { setTimeout } from 'node:timers/promises';
import { MpvClient } from '../src/main/mpvClient.js';
import { mpvExecutable } from '../src/main/mpvRuntime.js';
import { createMpvEqualizer } from '../src/main/mpvEqualizer.js';
import { flatEqualizer } from '../src/shared/equalizer.js';
// All samples are zero and mpv uses a null output. Never capture or play system audio.
test(
  'bundled mpv accepts live EQ changes without restarting playback or replacing other filters',
  { timeout: 30000 },
  async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mm-equalizer-silent-'));
    const client = new MpvClient({
      executable: mpvExecutable({ development: true, resources: '', root: process.cwd() }),
      extraArgs: ['--ao=null', '--pause=yes', '--keep-open=yes']
    });
    try {
      await client.start();
      await client.command(['af', 'add', '@other:lavfi=[anull]']);
      const equalizer = createMpvEqualizer(client);
      for (const rate of [8000, 22050, 48000, 96000]) {
        const data = Buffer.alloc(44 + rate * 2);
        data.write('RIFF');
        data.writeUInt32LE(data.length - 8, 4);
        data.write('WAVEfmt ', 8);
        data.writeUInt32LE(16, 16);
        data.writeUInt16LE(1, 20);
        data.writeUInt16LE(1, 22);
        data.writeUInt32LE(rate, 24);
        data.writeUInt32LE(rate * 2, 28);
        data.writeUInt16LE(2, 32);
        data.writeUInt16LE(16, 34);
        data.write('data', 36);
        data.writeUInt32LE(rate * 2, 40);
        const file = path.join(root, rate + '.wav');
        await fs.writeFile(file, data);
        await equalizer.set({ ...flatEqualizer(), enabled: true });
        await client.command(['loadfile', file, 'replace']);
        let params;
        for (let i = 0; i < 60; i++) {
          try {
            params = await client.command(['get_property', 'audio-params']);
            if (params?.samplerate) break;
          } catch {
            /* Audio parameters can be unavailable while opening. */
          }
          await setTimeout(25);
        }
        assert.equal(params?.samplerate, rate, 'Audio filter failed to initialize for ' + rate);
        const child = client.child;
        await equalizer.set({
          ...flatEqualizer(),
          enabled: true,
          preamp: -5,
          bands: [0, 0, 0, 0, 5, 0, 0, -2, 0, 0]
        });
        assert.equal(await client.command(['get_property', 'pause']), true);
        assert.equal(await client.command(['get_property', 'path']), file);
        assert.equal(client.child, child);
        let filters = await client.command(['get_property', 'af']);
        assert.ok(filters.some((filter) => filter.label === 'mmequalizer'));
        assert.ok(filters.some((filter) => filter.label === 'other'));
        await equalizer.set(flatEqualizer());
        filters = await client.command(['get_property', 'af']);
        assert.ok(!filters.some((filter) => filter.label === 'mmequalizer'));
        assert.ok(filters.some((filter) => filter.label === 'other'));
      }
    } finally {
      await client.close();
      await fs.rm(root, { recursive: true, force: true });
    }
  }
);
