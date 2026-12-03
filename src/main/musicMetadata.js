const mmPromise = import(/* @vite-ignore */ 'music-metadata');

export async function getTagInfo(file) {
  const mm = await mmPromise;
  const meta = await mm.parseFile(file);

  if (meta.quality.warnings.length > 0) {
    /* console.log('warnings- ', meta.quality.warnings); */
    return { warnings: true, tags: meta.native };
  }
  return { warnings: false, tags: meta.native };
}

// A supplementary parser failure must not erase tags already read by TagLib.
// Keep getTagInfo strict for tag-save verification and other authoritative reads.
export async function getCatalogTagInfo(file, read = getTagInfo, warn = console.warn) {
  try {
    return await read(file);
  } catch (error) {
    warn(`Supplementary metadata check failed for ${file}: ${error.message || error}`);
    return { warnings: true, tags: {} };
  }
}
