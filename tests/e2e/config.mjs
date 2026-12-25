import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export const ORIGIN = (process.env.SIM_ORIGIN || 'http://localhost:8080').replace(/\/+$/, '');
export const BASE = ORIGIN + '/simuladordiaadiatrabajodeveloper';
export const APP = BASE + '/app/public';

function commandExists(command) {
  try {
    const res = spawnSync(command, ['--version'], { stdio: 'ignore' });
    return res.status === 0;
  } catch {
    return false;
  }
}

export function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;

  const candidates = [];
  if (process.platform === 'win32') {
    candidates.push(
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe')
    );
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium'
    );
  } else {
    candidates.push(
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/snap/bin/chromium'
    );
  }
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }
  for (const command of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'chrome']) {
    if (commandExists(command)) {
      const which = spawnSync(process.platform === 'win32' ? 'where' : 'which', [command], { encoding: 'utf8' });
      if (which.status === 0 && which.stdout.trim()) return which.stdout.trim().split(/\r?\n/)[0];
    }
  }
  throw new Error('No se encontró Chrome. Define la variable CHROME_PATH.');
}

export const CHROME = findChrome();
export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
export const tempProfile = prefix => fs.mkdtempSync(path.join(os.tmpdir(), prefix));
