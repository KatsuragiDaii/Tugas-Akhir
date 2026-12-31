const { verifyToken } = require("../middleware/verifyToken.middleware");
const ctrl = require("../controller/users.controller");
module.exports = app => {
  const router = require("express").Router();
  ctrl.createTable();
  router.use((req,res,next) => { res.set("Cache-Control","no-store"); next(); });
  router.post("/login",ctrl.login);
  router.use(verifyToken);
  router.get("/byToken",ctrl.findByToken);
  router.get("/",ctrl.findAll);
  for (const action of ["profile","insert","edit","password","delete"]) {
    router.post("/" + action, ctrl.change(action));
  }
  app.use("/user",router);
};
