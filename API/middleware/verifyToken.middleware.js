const { verify } = require("../models/user.model");
exports.verifyToken = (req,res,next) => {
  verify(req.headers.authorization, (err, account) => {
    if (err?.code) return res.status(503).json({error:true,message:"Database akun tidak tersedia."});
    if (err) return res.status(401).json({error:true,message:"Sesi tidak berlaku. Silakan masuk kembali."});
    req.account = account;
    req.userId = account.id;
    next();
  });
};
