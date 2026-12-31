const model = require("../models/user.model");

function endpoint(run) {
  return async (req,res) => {
    try {
      const data = await run(req);
      res.json({ error:false, data });
    } catch (err) {
      const known = Number.isInteger(err.status) && err.status >= 400 && err.status < 500;
      if (!known) console.error("Account operation failed", err.code || err.name);
      res.status(known ? err.status : 503).json({error:true,
        message: known ? err.message : "Layanan akun tidak tersedia. Coba lagi."});
    }
  };
}
exports.createTable = () => model.create().catch(err => console.error("Account table",err.code));
exports.login = endpoint(req => model.login(req.body || {}));
exports.findAll = endpoint(req => model.list(req.account));
exports.findByToken = endpoint(({account:{id,name,role}}) => ({id,name,role}));
exports.change = action => endpoint(req => model.update(req.account, action, req.body || {}));
