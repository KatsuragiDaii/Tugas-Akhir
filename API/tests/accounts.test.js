const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { promisify } = require("node:util");
const express = require("express");
const bcrypt = require("bcrypt");

// Run explicitly from API with ACCOUNT_DB_TEST=1. One connection, random
// temporary table, no real users read or modified, no MQTT runtime.
test("account lifecycle and access restrictions", {skip: process.env.ACCOUNT_DB_TEST !== "1"}, async t => {
  require("dotenv").config();
  const pool = require("../models/db.model");
  const db = await promisify(pool.getConnection).call(pool);
  const table = "test_users_" + randomUUID().replaceAll("-","");
  const exec = promisify(db.query).bind(db);
  t.after(() => { db.destroy(); pool.end(); });
  await exec("CREATE TEMPORARY TABLE ?? LIKE users",[table]);
  const isolated = {
    query(sql,...args) {
      if (sql.startsWith("CREATE TABLE")) return args.at(-1)(null, {});
      db.query(sql.replace(/\busers\b/g,table),...args);
    },
    getConnection(cb) { cb(null, isolated); },
    release() {},
    destroy() { db.destroy(); }
  };
  require.cache[require.resolve("../models/db.model")].exports = isolated;
  process.env.SECRET_KEY = randomUUID();
  const pass = randomUUID();
  await exec("INSERT INTO ?? SET ?",[table,{name:"Demo",password:await bcrypt.hash(pass,10),role:"admin",refresh_token:""}]);
  const app = express();
  app.use(express.json());
  require("../routes/users.route")(app);
  const server = app.listen(0,"127.0.0.1");
  await new Promise(resolve=>server.once("listening",resolve));
  t.after(()=>server.close());
  const call = async (action,token,body,status=200) => {
    const response = await fetch("http://127.0.0.1:"+server.address().port+"/user"+action,{
      method:body?"POST":"GET", headers:{"Content-Type":"application/json",Authorization:token||""},
      body:body ? JSON.stringify(body) : undefined
    });
    assert.equal(response.status,status,action);
    const result = await response.json();
    assert.doesNotMatch(JSON.stringify(result), /"password"|"refresh_token"/);
    return result.data;
  };
  const admin = await call("/login",null,{username:"Demo",password:pass});
  const key = admin.token;
  await call("",null,null,401);
  const input={name:"Pengguna",role:"praktikan",password:randomUUID()};
  await call("/insert",key,{...input,role:"root"},400);
  const {id} = await call("/insert",key,input);
  await call("/insert",key,input,409);
  const user = await call("/login",null,{username:input.name,password:input.password});
  await call("",user.token,null,403);
  for (const action of ["insert","edit","password","delete"]) await call("/"+action,user.token,input,403);
  await call("/profile",user.token,{name:"X",role:"admin"},403);
  await call("/delete",key,{id:admin.id},400);
  await call("/edit",key,{id,name:"Baru",role:"dosen"});
  await call("/byToken",user.token,null,401);
  assert.ok((await call("",key)).some(u=>u.name==="Baru" && u.role==="dosen"));
  const password=randomUUID();
  await call("/password",key,{id,password});
  await call("/login",null,{username:"Baru",password:input.password},401);
  const changed=await call("/login",null,{username:"Baru",password});
  await call("/delete",key,{id});
  await call("/byToken",changed.token,null,401);
  assert.equal((await call("",key)).length,1);
  await call("/profile",key,{name:"Tes",currentPassword:password},403);
  const profile=await call("/profile",key,{name:"Tes",currentPassword:pass,password});
  assert.equal((await call("/byToken",profile.token)).name,"Tes");
  await call("/byToken",key,null,401);
  await call("/login",null,{username:"Tes",password});
});
