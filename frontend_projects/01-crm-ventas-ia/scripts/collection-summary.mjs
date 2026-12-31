import { stat, readFile } from 'node:fs/promises';
import { summarizeCollections, collectionSummaryCSV } from '../public/lab/caja/summary.mjs';
const [commercial,review,...rest]=process.argv.slice(2);
try{
  if(!commercial||rest.length)throw Error('Uso: node scripts/collection-summary.mjs cobros.json [revision.json]');
  const read=async file=>{if((await stat(file)).size>2*1024*1024)throw Error('Paquete supera 2 MiB.');return readFile(file,'utf8');};
  const result=summarizeCollections(await read(commercial),review?await read(review):null);
  process.stdout.write(collectionSummaryCSV(result)+'\n');
}catch(error){console.error('Resumen no generado: '+error.message);process.exitCode=1;}
