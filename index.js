const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb');

// Load .env variables
dotenv.config();

const Stripe = require('stripe');
const stripe = Stripe(process.env.STRIPE_SECRET_KEY);

const app = express();
const port = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());

// MongoDB URI
const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.kvpilzc.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;

const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  }
});

let usersCollection;
let worksheetCollection;
let paymentsCollection;
let payrollCollection;
let messagesCollection;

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

// PUT /users/:id/make-admin
app.put("/users/:id/make-admin", async (req, res) => {
  try {
    const userId = req.params.id;

    // Optional: Add a check to only allow current admins to promote others
    // Example: if (!req.user || req.user.role !== "Admin") return res.status(403).json({ error: "Forbidden" });

    const result = await usersCollection.updateOne(
      { _id: new ObjectId(userId) },
      { $set: { role: "Admin" } }
    );

    if (result.modifiedCount === 0) {
      return res.status(404).json({ error: "User not found or already admin" });
    }

    res.json({ success: true, message: "User promoted to Admin" });
  } catch (err) {
    console.error("PUT /users/:id/make-admin error:", err);
    res.status(500).json({ error: err.message });
  }
});
// PATCH /users/:id/fire
app.patch("/users/:id/fire", async (req, res) => {
  try {
    const id = req.params.id;
    const result = await usersCollection.updateOne(
      { _id: new ObjectId(id) },
      { $set: { isFired: true } }
    );
    res.json({ success: result.modifiedCount > 0 });
  } catch (err) {
    console.error("PATCH /users/:id/fire error:", err);
    res.status(500).json({ error: err.message });
  }
});
// PUT /users/:id/make-hr
app.put("/users/:id/make-hr", async (req, res) => {
  try {
    const result = await usersCollection.updateOne(
      { _id: new ObjectId(req.params.id), role: "Employee" },
      { $set: { role: "HR" } }
    );
    res.json({ success: result.modifiedCount > 0 });
  } catch (err) {
    console.error("PUT /users/:id/make-hr error:", err);
    res.status(500).json({ error: err.message });
  }
});
// PATCH /users/:id/salary
app.patch("/users/:id/salary", async (req, res) => {
  try {
    const { salary } = req.body;
    if (!salary) return res.status(400).json({ error: "Salary required" });

    const result = await usersCollection.updateOne(
      { _id: new ObjectId(req.params.id) },
      { $set: { salary: parseFloat(salary) } }
    );
    res.json({ success: result.modifiedCount > 0 });
  } catch (err) {
    console.error("PATCH /users/:id/salary error:", err);
    res.status(500).json({ error: err.message });
  }
});

app.patch("/payroll/:id/pay", async (req, res) => {
  try {
    const id = req.params.id;
    const paymentDate = new Date();

    console.log("💥 Attempting to pay payroll with ID:", id);

    const payroll = await payrollCollection.findOne({
      _id: new ObjectId(id),
      status: { $ne: "paid" }
    });

    if (!payroll) {
      console.log("❌ Payroll not found or already paid");
      return res.status(404).json({ error: "Payroll not found or already paid" });
    }

    console.log("🧾 Payroll found:", payroll);

    const insertResult = await paymentsCollection.insertOne({
      employeeId: payroll.employeeId,
      name: payroll.name,
      email: payroll.email,
      salary: payroll.salary,
      month: payroll.month,
      year: payroll.year,
      paymentDate
    });

    console.log("✅ Payment inserted:", insertResult.insertedId);

    const transactionId = insertResult.insertedId.toString();
    await paymentsCollection.updateOne(
      { _id: insertResult.insertedId },
      { $set: { transactionId } }
    );

    await payrollCollection.updateOne(
      { _id: new ObjectId(id) },
      { $set: { status: "paid", paymentDate } }
    );

    console.log("📌 Payroll updated as paid");

    res.json({ success: true });
  } catch (err) {
    console.error("PATCH /payroll/:id/pay error:", err);
    res.status(500).json({ error: err.message });
  }
});






// ✅ POST route to save user from Register/Login
app.post("/users", async (req, res) => {
  try {
    const user = req.body;
    const existing = await usersCollection.findOne({ uid: user.uid });

    if (existing) {
      return res.status(200).json({ message: "User already exists" });
    }

    user.isVerified = false; // default value
    const result = await usersCollection.insertOne(user);
    res.status(201).json({ message: "User created", insertedId: result.insertedId });
  } catch (err) {
    console.error("POST /users error:", err);
    res.status(500).json({ error: err.message });
  }
});
// ✅ GET: Single user by email
app.get("/users/:email", async (req, res) => {
  try {
    const email = req.params.email;
    const user = await usersCollection.findOne({ email });

    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    res.json(user);
  } catch (err) {
    console.error("GET /users/:email error:", err);
    res.status(500).json({ error: err.message });
  }
});



// ✅ POST: Add a worksheet task
// app.post("/worksheets", async (req, res) => {
//   try {
//     const task = req.body;
//     const result = await worksheetCollection.insertOne(task);
//     res.status(201).json(result);
//   } catch (err) {
//     console.error("POST /worksheets error:", err);
//     res.status(500).json({ error: err.message });
//   }
// });
// ✅ POST: Add a worksheet task
app.post("/worksheets", async (req, res) => {
  try {
    const { task, hours, date, email, name } = req.body;

    if (!email || !task || !hours || !date) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    let finalName = name;

    // Optional fallback: Fetch name if missing
    if (!finalName) {
      const user = await usersCollection.findOne({ email });
      if (user?.name) {
        finalName = user.name;
      } else {
        finalName = "Unknown"; // fallback if user not found
      }
    }

    const newTask = {
      task,
      hours: Number(hours),
      date,
      email,
      name: finalName,
    };

    const result = await worksheetCollection.insertOne(newTask);
    res.status(201).json(result);
  } catch (err) {
    console.error("POST /worksheets error:", err);
    res.status(500).json({ error: err.message });
  }
});


// ✅ GET: Get all worksheet tasks for a specific employee (by email)
app.get("/worksheets", async (req, res) => {
  try {
    const email = req.query.email;
    if (!email) return res.status(400).json({ error: "Email is required" });

    const tasks = await worksheetCollection.find({ email }).sort({ date: -1 }).toArray();
    res.send(tasks);
  } catch (err) {
    console.error("GET /worksheets error:", err);
    res.status(500).json({ error: err.message });
  }
});

// ✅ DELETE: Delete a worksheet task
app.delete("/worksheets/:id", async (req, res) => {
  try {
    const id = req.params.id;
    const result = await worksheetCollection.deleteOne({ _id: new ObjectId(id) });
    res.send(result);
  } catch (err) {
    console.error("DELETE /worksheets/:id error:", err);
    res.status(500).json({ error: err.message });
  }
});

// // ✅ PUT: Update a worksheet task
// app.put("/worksheets/:id", async (req, res) => {
//   try {
//     const id = req.params.id;
//     const updatedTask = req.body;
//     const result = await worksheetCollection.updateOne(
//       { _id: new ObjectId(id) },
//       { $set: updatedTask }
//     );
//     res.send(result);
//   } catch (err) {
//     console.error("PUT /worksheets/:id error:", err);
//     res.status(500).json({ error: err.message });
//   }
// });
app.put("/worksheets/:id", async (req, res) => {
  try {
    const id = req.params.id;
    let { task, hours, date } = req.body;

    // Find the original task (to get email and name)
    const original = await worksheetCollection.findOne({ _id: new ObjectId(id) });
    if (!original) {
      return res.status(404).json({ error: "Worksheet not found" });
    }

    let name = original.name;
    const email = original.email;

    // If name is missing (from old data), fetch it
    if (!name) {
      const user = await usersCollection.findOne({ email });
      name = user?.name || "Unknown";
    }

    const updatedTask = {
      task,
      hours: Number(hours),
      date,
      name,     // ✅ ensure name is stored again
      email,    // ✅ keep original email
    };

    const result = await worksheetCollection.updateOne(
      { _id: new ObjectId(id) },
      { $set: updatedTask }
    );

    res.send(result);
  } catch (err) {
    console.error("PUT /worksheets/:id error:", err);
    res.status(500).json({ error: err.message });
  }
});


// ✅ GET payment history for an employee with pagination
app.get("/payment-history", async (req, res) => {
  try {
    const email = req.query.email;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 5;
    const skip = (page - 1) * limit;

    if (!email) {
      return res.status(400).json({ error: "Email is required" });
    }

    const query = { email };
    const cursor = paymentsCollection
      .find(query)
      .sort({ year: 1, month: 1 }) // Sort by earliest Month/Year
      .skip(skip)
      .limit(limit);

    const payments = await cursor.toArray();
    const total = await paymentsCollection.countDocuments(query);

    res.json({
      payments,
      total,
      currentPage: page,
      totalPages: Math.ceil(total / limit),
    });
  } catch (err) {
    console.error("GET /payment-history error:", err);
    res.status(500).json({ error: err.message });
  }
});

// ✅ FIXED: Return all active (not fired) employees, whether verified or not
app.get("/users", async (req, res) => {
  try {
    const employees = await usersCollection
      .find({ isFired: { $ne: true } }) // ❗ only exclude fired employees
      .toArray();

    res.json(employees);
  } catch (err) {
    console.error("GET /users error:", err);
    res.status(500).json({ error: err.message });
  }
});


// Admin route: Return ALL users regardless of verification status
app.get("/users/all", async (req, res) => {
  try {
    const users = await usersCollection.find({}).toArray();
    res.json(users);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


app.patch("/users/:id/verify", async (req, res) => {
  try {
    const userId = req.params.id;
    const { isVerified } = req.body;

    const result = await usersCollection.updateOne(
      { _id: new ObjectId(userId) },
      { $set: { isVerified } }
    );

    res.json({ success: result.modifiedCount > 0 });
  } catch (err) {
    console.error("PATCH /users/:id/verify error:", err);
    res.status(500).json({ error: err.message });
  }
});

app.post("/payroll", async (req, res) => {
  try {
    const { employeeId, name, email, salary, month, year } = req.body;

    if (!employeeId || !month || !year || !salary || !email) {
      return res.status(400).json({ error: "All fields required" });
    }

    const result = await payrollCollection.insertOne({
      employeeId,
      name,
      email,
      salary,
      month,
      year,
      status: "pending", // default for admin approval
      createdAt: new Date()
    });

    res.status(201).json({ message: "Payroll request created", insertedId: result.insertedId });
  } catch (err) {
    console.error("POST /payroll error:", err);
    res.status(500).json({ error: err.message });
  }
});
// ADD THIS MISSING ROUTE 👇
app.get("/payroll", async (req, res) => {
  try {
    const payrolls = await payrollCollection.find({}).toArray();
    res.json(payrolls);
  } catch (err) {
    console.error("GET /payroll error:", err);
    res.status(500).json({ error: err.message });
  }
});

// GET salary history for specific employee by email/uid
app.get("/employee-salary-history/:slug", async (req, res) => {
  try {
    const slug = req.params.slug;

    const user = await usersCollection.findOne({
      $or: [{ email: slug }, { uid: slug }]
    });

    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    const payments = await paymentsCollection
      .find({ email: user.email })
      .sort({ year: 1, month: 1 })
      .toArray();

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
    console.error("GET /employee-salary-history/:slug error:", err);
    res.status(500).json({ error: err.message });
  }
});
// GET /details/:slug  (or /employee-details/:slug)
app.get('/details/:slug', async (req, res) => {
  try {
    const slug = req.params.slug;

    // Find user by email or uid
    const user = await usersCollection.findOne({
      $or: [{ email: slug }, { uid: slug }]
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Get payments sorted by year/month
    const payments = await paymentsCollection
      .find({ email: user.email })
      .sort({ year: 1, month: 1 })
      .toArray();

    res.json({
      user: {
        name: user.name,
        photo: user.photo, // or user.photoURL
        designation: user.designation,
        email: user.email,
      },
      payments,
    });
  } catch (err) {
    console.error('GET /details/:slug error:', err);
    res.status(500).json({ error: err.message });
  }
});

app.get('/progress', async (req, res) => {
  try {
    const { email, month } = req.query;

    if (!month) {
      return res.status(400).json({ error: "Month is required" });
    }

    const monthMap = {
      January: 0, February: 1, March: 2, April: 3,
      May: 4, June: 5, July: 6, August: 7,
      September: 8, October: 9, November: 10, December: 11
    };

    const monthIndex = monthMap[month];
    if (monthIndex === undefined) {
      return res.status(400).json({ error: "Invalid month name" });
    }

    const allTasks = await worksheetCollection
      .find(email ? { email } : {})
      .toArray();

    const filtered = allTasks.filter(task => {
      if (!task.date) return false;

      const dateObj = new Date(task.date);
      return dateObj.getMonth() === monthIndex;
    });

    // Add missing names from users collection
    const enriched = await Promise.all(
      filtered.map(async (task) => {
        if (!task.name) {
          const user = await usersCollection.findOne({ email: task.email });
          task.name = user?.name || "Unknown";
        }
        return task;
      })
    );

    // Sort by date descending
    enriched.sort((a, b) => new Date(b.date) - new Date(a.date));

    res.json(enriched);
  } catch (err) {
    console.error("GET /progress error:", err);
    res.status(500).json({ error: err.message });
  }
});



// message for admin
app.post("/messages", async (req, res) => {
  try {
    const { email, message } = req.body;

    if (!email || !message) {
      return res.status(400).json({ error: "Email and message are required" });
    }

    const result = await messagesCollection.insertOne({
      email,
      message,
      createdAt: new Date()
    });

    res.status(201).json({ success: true, insertedId: result.insertedId });
  } catch (err) {
    console.error("POST /messages error:", err);
    res.status(500).json({ error: err.message });
  }
});
// ✅ GET: View all messages (admin only)
app.get("/messages", async (req, res) => {
  try {
    const messages = await messagesCollection
      .find({})
      .sort({ createdAt: -1 }) // newest first
      .toArray();

    res.json(messages);
  } catch (err) {
    console.error("GET /messages error:", err);
    res.status(500).json({ error: err.message });
  }
});
// ✅ ADD THIS route BEFORE app.listen
app.get("/users/all", async (req, res) => {
  try {
    const users = await usersCollection.find({}).toArray();
    res.json(users);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
// POST /create-payment-intent
app.post("/create-payment-intent", async (req, res) => {
  try {
    const { salary } = req.body;

    if (!salary || isNaN(salary)) {
      return res.status(400).json({ error: "Invalid salary" });
    }

    const amount = parseInt(salary) * 100; // Stripe expects amount in cents

    const paymentIntent = await stripe.paymentIntents.create({
      amount,
      currency: "bdt", // Bangladeshi Taka
      payment_method_types: ["card"],
    });

    res.send({
      clientSecret: paymentIntent.client_secret,
    });
  } catch (err) {
    console.error("Stripe Payment Intent error:", err);
    res.status(500).json({ error: err.message });
  }
});



// Test route
app.get('/', (req, res) => {
  res.send('HRPulse Server is Running...');
});

app.listen(port, () => {
  console.log(`🚀 Server running on port ${port}`);
});
