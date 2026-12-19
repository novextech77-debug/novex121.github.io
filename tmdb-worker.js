const ORIGIN="https://novextech77-debug.github.io";
const ENDPOINTS=[
 /^trending\/(all|movie|tv)\/(day|week)$/,
 /^movie\/[0-9]+$/,
 /^tv\/[0-9]+$/,
 /^tv\/[0-9]+\/season\/[0-9]+$/,
 /^search\/(movie|tv|multi)$/,
 /^discover\/(movie|tv)$/,
 /^genre\/(movie|tv)\/list$/,
 /^movie\/[0-9]+\/recommendations$/,
 /^tv\/[0-9]+\/recommendations$/,
 /^movie\/[0-9]+\/similar$/,
 /^tv\/[0-9]+\/similar$/
];
const PARAMS=new Set(["language","page","query","include_adult","sort_by","with_genres","with_original_language","region","year","primary_release_year","first_air_date_year","append_to_response","watch_region","with_watch_providers","vote_average.gte","vote_count.gte"]);
function reply(body,status){
 return new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Methods":"GET, OPTIONS","Access-Control-Allow-Headers":"Content-Type","Vary":"Origin","Cache-Control":"no-store"}});
}
export default {
 async fetch(request,env){
  const origin=request.headers.get("Origin");
  if(origin && origin!==ORIGIN) return new Response("Forbidden",{status:403});
  if(request.method==="OPTIONS") return new Response(null,{status:204,headers:{"Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Methods":"GET, OPTIONS","Access-Control-Allow-Headers":"Content-Type","Vary":"Origin"}});
  if(request.method!=="GET") return reply({error:"Method not allowed"},405);
  const incoming=new URL(request.url);
  const endpoint=incoming.searchParams.get("endpoint")||"";
  if(endpoint.length>160 || !ENDPOINTS.some(pattern=>pattern.test(endpoint))) return reply({error:"TMDB endpoint not allowed"},400);
  const tmdb=new URL("https://api.themoviedb.org/3/"+endpoint);
  for(const [name,value] of incoming.searchParams){
   if(name==="endpoint") continue;
   if(!PARAMS.has(name)) return reply({error:"Query parameter not allowed"},400);
   tmdb.searchParams.set(name,value.slice(0,300));
  }
  if(env.TMDB_ACCESS_TOKEN) {
   // Bearer token authentication is preferred when configured.
  } else if(env.TMDB_API_KEY) tmdb.searchParams.set("api_key",env.TMDB_API_KEY);
  else return reply({error:"TMDB credentials are not configured"},500);
  const headers=env.TMDB_ACCESS_TOKEN?{Authorization:"Bearer "+env.TMDB_ACCESS_TOKEN}:{};
  try{
   const upstream=await fetch(tmdb.toString(),{headers});
   return new Response(upstream.body,{status:upstream.status,headers:{"Content-Type":upstream.headers.get("Content-Type")||"application/json","Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Methods":"GET, OPTIONS","Access-Control-Allow-Headers":"Content-Type","Vary":"Origin","Cache-Control":upstream.ok?"public, max-age=60":"no-store"}});
  }catch(error){
   console.error(JSON.stringify({message:"TMDB upstream request failed",error:error instanceof Error?error.message:"unknown"}));
   return reply({error:"TMDB service temporarily unavailable"},502);
  }
 }
};