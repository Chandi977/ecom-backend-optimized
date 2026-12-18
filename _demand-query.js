const mongoose = require("mongoose");
const uri = process.env.MONGODB_URI;
mongoose.connect(uri).then(async () => {
  const db = mongoose.connection.db;
  const topSearches = await db.collection("searchquerylogs").aggregate([
    { $group: { _id: "$query", searches: { $sum: 1 } } },
    { $sort: { searches: -1 } },
    { $limit: 20 },
  ]).toArray();
  console.log("TOP SEARCHES");
  console.log(JSON.stringify(topSearches, null, 2));

  const topViews = await db.collection("productviewlogs").aggregate([
    { $group: { _id: "$productId", views: { $sum: 1 }, name: { $first: "$productName" } } },
    { $sort: { views: -1 } },
    { $limit: 20 },
  ]).toArray();
  console.log("TOP VIEWS");
  console.log(JSON.stringify(topViews, null, 2));
  await mongoose.disconnect();
}).catch((e) => { console.error("ERR", e.message); process.exit(1); });
