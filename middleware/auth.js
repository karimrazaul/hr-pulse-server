// middleware/auth.js
const jwt = require("jsonwebtoken");

const verifyToken = (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader) return res.status(401).json({ error: "Unauthorized" });

  const token = authHeader.split(" ")[1]; // Bearer token

  jwt.verify(token, process.env.JWT_SECRET, (err, decoded) => {
    if (err) return res.status(403).json({ error: "Forbidden" });

    req.user = decoded; // decoded contains email and role
    next();
  });
};

const isAdmin = (req, res, next) => {
  if (req.user?.role !== "Admin") return res.status(403).json({ error: "Admin only" });
  next();
};

const isHR = (req, res, next) => {
  if (req.user?.role !== "HR") return res.status(403).json({ error: "HR only" });
  next();
};

const isEmployee = (req, res, next) => {
  if (req.user?.role !== "Employee") return res.status(403).json({ error: "Employee only" });
  next();
};

module.exports = { verifyToken, isAdmin, isHR, isEmployee };
