import { isValidId } from "../../utils/helpers.js";
import { getCategoriesFromDB, getCategoryByIdFromDB, createCategoryInDB, updateCategoryInDB, deleteCategoryFromDB, countListingsInCategory } from "./model.js";
export async function getCategories(req, res) {
  try {
    const items = await getCategoriesFromDB(req.dbUser?.role !== "admin");
    res.json({ success: true, items });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function createCategory(req, res) {
  try {
    const { name, description, image } = req.body || {};
    if (!name?.trim()) return res.status(400).json({ success: false, message: "Category name is required" });
    const r = await createCategoryInDB({ name: name.trim(), description: description || "", image: image || "", isActive: req.body.isActive !== false, createdAt: new Date() });
    res.status(201).json({ success: true, insertedId: r.insertedId });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function updateCategory(req, res) {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid category ID" });
    const { _id: _ignoredId, createdAt: _createdAt, ...data } = req.body || {};
    data.updatedAt = new Date();
    const r = await updateCategoryInDB(req.params.id, data);
    if (!r.matchedCount) return res.status(404).json({ success: false, message: "Category not found" });
    res.json({ success: true, message: "Category updated" });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function deleteCategory(req, res) {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid category ID" });
    const used = await countListingsInCategory(req.params.id);
    if (used > 0) return res.status(400).json({ success: false, message: `Cannot delete: ${used} listing(s) use this category` });
    const r = await deleteCategoryFromDB(req.params.id);
    if (!r.deletedCount) return res.status(404).json({ success: false, message: "Category not found" });
    res.json({ success: true, message: "Category deleted" });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export { getCategoryByIdFromDB };
