import { chmod,copyFile,mkdir,mkdtemp,rename,rm } from 'node:fs/promises';
import { fileURLToPath,pathToFileURL } from 'node:url';
import { publicFiles } from './public-files.js';

const dist=new URL('./dist/',import.meta.url);
const stage=pathToFileURL(`${await mkdtemp(fileURLToPath(new URL('./.dist-',import.meta.url)))}/`);
try {
  await mkdir(new URL('./art/',stage));
  for (const file of publicFiles) await copyFile(new URL(file,import.meta.url),new URL(file,stage));
  await chmod(stage,0o755);
  await rm(dist,{recursive:true,force:true});
  await rename(stage,dist);
} finally {
  await rm(stage,{recursive:true,force:true});
}
console.log(`dist/ · ${publicFiles.length} static files`);
