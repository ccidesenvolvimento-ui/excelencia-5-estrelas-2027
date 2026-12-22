"use strict";
// TLS somente no loopback do laboratório; não altera o cliente de produção.
const fs=require("node:fs"),https=require("node:https"),http=require("node:http"),assert=require("node:assert/strict");
assert.equal(process.env.EUL03_CLUSTER_DESCARTAVEL,"SIM");
https.createServer({key:fs.readFileSync(process.env.EUL03_AUTH_KEY),cert:fs.readFileSync(process.env.EUL03_AUTH_CERT)},(req,res)=>{
 if(!req.url.startsWith("/auth/v1/")){res.writeHead(404).end();return}
 const p=http.request({host:"127.0.0.1",port:9999,path:req.url.slice("/auth/v1".length),method:req.method,headers:{...req.headers,host:"auth.excelencia-piloto.example","x-forwarded-proto":"https"}},r=>{res.writeHead(r.statusCode,r.headers);r.pipe(res)});
 p.on("error",()=>res.writeHead(502).end());req.pipe(p);
}).listen(8443,"127.0.0.1");
