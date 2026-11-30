const winston = require('winston');
import path from 'node:path';
import { app } from 'electron';
import { paths } from '../paths.js';

// Create the Winston logger
const logPath = paths.testProfile
  ? path.join(paths.logs, 'app.log')
  : path.join(app.getPath('documents'), 'Music-Molecule', 'logs', 'app.log');
export const logger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(winston.format.timestamp(), winston.format.json()),
  transports: [new winston.transports.File({ filename: logPath, level: 'error' })]
});
