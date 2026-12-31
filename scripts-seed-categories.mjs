import "dotenv/config";
import { MongoClient } from "mongodb";
const cats = [
  ["Electronics", "Phones, laptops, gadgets and accessories"],
  ["Furniture", "Tables, chairs, beds and home furniture"],
  ["Vehicles", "Cars, bikes and vehicle parts"],
  ["Books", "Textbooks, novels and comics"],
  ["Fashion", "Clothing, shoes and accessories"],
  ["Home Appliances", "Fridge, cooker, fans and more"],
  ["Sports & Fitness", "Bats, dumbbells, cycles and gear"],
  ["Others", "Everything else the community sells"],
];
const c = new MongoClient(process.env.MONGODB_URI); await c.connect();
const db = c.db(process.env.MONGODB_DB || "bechedaw");
for (const [name, description] of cats) {
  await db.collection("categories").updateOne({ name }, { $setOnInsert: { name, description, image: "", isActive: true, createdAt: new Date() } }, { upsert: true });
}
console.log("categories seeded:", await db.collection("categories").countDocuments());
await c.close();
