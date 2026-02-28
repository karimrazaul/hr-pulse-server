// Basic Setup
const express = require('express');
const cors = require('cors');
const jwt = require("jsonwebtoken");
const { verifyToken, isAdmin, isHR, isEmployee } = require("./middleware/auth");

const dotenv = require('dotenv');
const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb');
const Stripe = require('stripe');

dotenv.config();

const stripe = Stripe(process.env.STRIPE_SECRET_KEY);
const app = express();
const port = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// MongoDB connection
const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.kvpilzc.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  }
});

let usersCollection, worksheetCollection, paymentsCollection, payrollCollection, messagesCollection;

async function run() {
  try {
    await client.connect();
    const db = client.db("hrPulse");
    usersCollection = db.collection("users");
    worksheetCollection = db.collection("worksheets");
    paymentsCollection = db.collection("payments");
    payrollCollection = db.collection("payroll");
    messagesCollection = db.collection("messages");

    console.log("✅ Connected to MongoDB");
  } catch (err) {
    console.error("❌ MongoDB connection failed:", err);
  }
}
run().catch(console.dir);


// ========== USERS ==========

// ✅ Get ALL users (important: put BEFORE /users/:email)
app.get("/users/all", async (req, res) => {
  try {
    const users = await usersCollection.find({}).toArray();
    res.json(users);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ✅ Get active (not fired) employees
app.get("/users", async (req, res) => {
  try {
    const employees = await usersCollection.find({ isFired: { $ne: true } }).toArray();
    res.json(employees);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ✅ Get single user by email
app.get("/users/:email", async (req, res) => {
  try {
    const user = await usersCollection.findOne({ email: req.params.email });
    if (!user) return res.status(404).json({ error: "User not found" });
    res.json(user);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ✅ Save new user
app.post("/users", async (req, res) => {
  try {
    const user = req.body;
    const existing = await usersCollection.findOne({ uid: user.uid });
    if (existing) return res.status(200).json({ message: "User already exists" });

    user.isVerified = false;
    const result = await usersCollection.insertOne(user);
    res.status(201).json({ message: "User created", insertedId: result.insertedId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 🔐 Issue JWT Token to frontend after login/registration
app.post("/jwt", async (req, res) => {
  const { email } = req.body;

  const user = await usersCollection.findOne({ email });
  if (!user) return res.status(401).json({ error: "User not found" });

  const token = jwt.sign(
    { email: user.email, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: "7d" }
  );

  res.json({ token });
});


// Role and Status Updates
app.put("/users/:id/make-admin", async (req, res) => {
  try {
    const result = await usersCollection.updateOne(
      { _id: new ObjectId(req.params.id) },
      { $set: { role: "Admin" } }
    );
    if (result.modifiedCount === 0) return res.status(404).json({ error: "User not found or already admin" });
    res.json({ success: true, message: "User promoted to Admin" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


app.put("/users/:id/make-hr", async (req, res) => {
  try {
    const result = await usersCollection.updateOne(
      { _id: new ObjectId(req.params.id), role: "Employee" },
      { $set: { role: "HR" } }
    );
    res.json({ success: result.modifiedCount > 0 });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch("/users/:id/fire", async (req, res) => {
  try {
    const result = await usersCollection.updateOne(
      { _id: new ObjectId(req.params.id) },
      { $set: { isFired: true } }
    );
    res.json({ success: result.modifiedCount > 0 });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch("/users/:id/salary",verifyToken, isAdmin, async (req, res) => {
  try {
    const { salary } = req.body;
    if (!salary) return res.status(400).json({ error: "Salary required" });

    const result = await usersCollection.updateOne(
      { _id: new ObjectId(req.params.id) },
      { $set: { salary: parseFloat(salary) } }
    );
    res.json({ success: result.modifiedCount > 0 });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch("/users/:id/verify", async (req, res) => {
  try {
    const result = await usersCollection.updateOne(
      { _id: new ObjectId(req.params.id) },
      { $set: { isVerified: req.body.isVerified } }
    );
    res.json({ success: result.modifiedCount > 0 });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ========== WORK SHEETS ==========

app.post("/worksheets", async (req, res) => {
  try {
    const { task, hours, date, email, name } = req.body;
    if (!email || !task || !hours || !date) return res.status(400).json({ error: "Missing fields" });

    let finalName = name;
    if (!finalName) {
      const user = await usersCollection.findOne({ email });
      finalName = user?.name || "Unknown";
    }

    const newTask = { task, hours: Number(hours), date, email, name: finalName };
    const result = await worksheetCollection.insertOne(newTask);
    res.status(201).json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/worksheets", async (req, res) => {
  try {
    const email = req.query.email;
    if (!email) return res.status(400).json({ error: "Email is required" });

    const tasks = await worksheetCollection.find({ email }).sort({ date: -1 }).toArray();
    res.send(tasks);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put("/worksheets/:id", async (req, res) => {
  try {
    const id = req.params.id;
    const original = await worksheetCollection.findOne({ _id: new ObjectId(id) });
    if (!original) return res.status(404).json({ error: "Worksheet not found" });

    const { task, hours, date } = req.body;
    const updated = {
      task,
      hours: Number(hours),
      date,
      email: original.email,
      name: original.name || (await usersCollection.findOne({ email: original.email }))?.name || "Unknown"
    };

    const result = await worksheetCollection.updateOne({ _id: new ObjectId(id) }, { $set: updated });
    res.send(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete("/worksheets/:id", async (req, res) => {
  try {
    const result = await worksheetCollection.deleteOne({ _id: new ObjectId(req.params.id) });
    res.send(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ========== PAYMENTS & PAYROLL ==========

app.post("/payroll",verifyToken, isHR, async (req, res) => {
  try {
    const { employeeId, name, email, salary, month, year } = req.body;

    // ✅ Required fields
    if (!employeeId || !month || !year || !salary || !email) {
      return res.status(400).json({ error: "All fields required" });
    }

    // ✅ Month & year format validation
    const validMonths = /^(january|february|march|april|may|june|july|august|september|october|november|december)$/i;
    if (!validMonths.test(month) || year < 2000 || year > 2100) {
      return res.status(400).json({ error: "Invalid month or year" });
    }

    // ✅ Prevent duplicate payment for same month/year
    const existingPayment = await payrollCollection.findOne({
      employeeId,
      month,
      year,
      status: "paid"
    });

    if (existingPayment) {
      return res.status(400).json({
        error: `Salary already paid for ${month}, ${year}`
      });
    }

    // ✅ Insert payroll request
    const result = await payrollCollection.insertOne({
      employeeId,
      name,
      email,
      salary,
      month: month.toLowerCase(), // normalize month
      year,
      status: "pending",
      createdAt: new Date()
    });

    res.status(201).json({ message: "Payroll request created", insertedId: result.insertedId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});



app.get("/payroll", async (req, res) => {
  try {
    const payrolls = await payrollCollection.find({}).toArray();
    res.json(payrolls);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch("/payroll/:id/pay", async (req, res) => {
  try {
    const id = req.params.id;
    const payroll = await payrollCollection.findOne({ _id: new ObjectId(id), status: { $ne: "paid" } });

    if (!payroll) return res.status(404).json({ error: "Not found or already paid" });

    const paymentDate = new Date();
    const result = await paymentsCollection.insertOne({ ...payroll, paymentDate });
    const transactionId = result.insertedId.toString();

    await paymentsCollection.updateOne({ _id: result.insertedId }, { $set: { transactionId } });
    await payrollCollection.updateOne({ _id: new ObjectId(id) }, { $set: { status: "paid", paymentDate } });

    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/payment-history", async (req, res) => {
  try {
    const email = req.query.email;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 5;
    const skip = (page - 1) * limit;

    if (!email) return res.status(400).json({ error: "Email is required" });

    const query = { email };
    const payments = await paymentsCollection.find(query).sort({ year: 1, month: 1 }).skip(skip).limit(limit).toArray();
    const total = await paymentsCollection.countDocuments(query);

    res.json({
      payments,
      total,
      currentPage: page,
      totalPages: Math.ceil(total / limit),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ========== DETAILS & PROGRESS ==========

app.get("/employee-salary-history/:slug", async (req, res) => {
  try {
    const slug = req.params.slug;
    const user = await usersCollection.findOne({ $or: [{ email: slug }, { uid: slug }] });
    if (!user) return res.status(404).json({ error: "User not found" });

    const payments = await paymentsCollection.find({ email: user.email }).sort({ year: 1, month: 1 }).toArray();
    res.json({
      user: {
        name: user.name,
        photo: user.photo,
        designation: user.designation,
        email: user.email
      },
      payments
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/details/:slug", async (req, res) => {
  try {
    const slug = req.params.slug;
    const user = await usersCollection.findOne({ $or: [{ email: slug }, { uid: slug }] });
    if (!user) return res.status(404).json({ error: "User not found" });

    const payments = await paymentsCollection.find({ email: user.email }).sort({ year: 1, month: 1 }).toArray();
    res.json({ user, payments });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/progress", async (req, res) => {
  try {
    const { email, month } = req.query;
    if (!month) return res.status(400).json({ error: "Month is required" });

    const monthIndex = new Date(`${month} 1, 2000`).getMonth();
    const allTasks = await worksheetCollection.find(email ? { email } : {}).toArray();

    const filtered = allTasks.filter(task => new Date(task.date).getMonth() === monthIndex);

    const enriched = await Promise.all(
      filtered.map(async (task) => {
        if (!task.name) {
          const user = await usersCollection.findOne({ email: task.email });
          task.name = user?.name || "Unknown";
        }
        return task;
      })
    );

    enriched.sort((a, b) => new Date(b.date) - new Date(a.date));
    res.json(enriched);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ========== MESSAGES ==========

app.post("/messages", async (req, res) => {
  try {
    const { email, message } = req.body;
    if (!email || !message) return res.status(400).json({ error: "Email and message are required" });

    const result = await messagesCollection.insertOne({ email, message, createdAt: new Date() });
    res.status(201).json({ success: true, insertedId: result.insertedId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/messages", async (req, res) => {
  try {
    const messages = await messagesCollection.find({}).sort({ createdAt: -1 }).toArray();
    res.json(messages);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ========== STRIPE PAYMENT ==========

app.post("/create-payment-intent", async (req, res) => {
  try {
    const { salary } = req.body;
    if (!salary || isNaN(salary)) return res.status(400).json({ error: "Invalid salary" });

    const amount = parseInt(salary) * 100;

    const paymentIntent = await stripe.paymentIntents.create({
      amount,
      currency: "bdt",
      payment_method_types: ["card"],
    });

    res.send({ clientSecret: paymentIntent.client_secret });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Test Route
app.get("/", (req, res) => {
  res.send("HRPulse Server is Running...");
});

app.listen(port, () => {
  console.log(`🚀 Server running on port ${port}`);
});
