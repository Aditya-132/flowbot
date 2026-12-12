// Persistent PostgreSQL-backed worker for FlowBot Global Lead Finder.
// Run as a separate long-lived process: npm run worker --prefix backend
const store=require("./store");
const globalLeadFinder=require("./global-lead-finder");
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let stopping=false;
for(const signal of ["SIGINT","SIGTERM"])process.on(signal,()=>{stopping=true;});
async function main(){
  if(typeof process.loadEnvFile==="function"){try{process.loadEnvFile(require("path").join(__dirname,".env"));}catch(error){if(error.code!=="ENOENT")throw error;}}
  await store.ready();
  console.log("[global-lead-worker] started; polling PostgreSQL queue");
  while(!stopping){
    try{
      const result=await globalLeadFinder.runWorkerOnce();
      await sleep(result.worked?1200:8000);
    }catch(error){
      console.error("[global-lead-worker] tick failed:",error.message);
      await sleep(5000);
    }
  }
  await store.pool.end();
  console.log("[global-lead-worker] stopped");
}
main().catch(error=>{console.error("[global-lead-worker] fatal:",error);process.exitCode=1;});
