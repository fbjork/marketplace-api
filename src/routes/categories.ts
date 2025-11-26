import { Hono } from 'hono';
import { db } from '../db';
import type { Category } from '../db/schema';

const categories = new Hono();

function formatCategoryResponse(category: Category) {
  return {
    id: category.id,
    name: category.name,
    slug: category.slug,
    description: category.description,
    parentId: category.parentId,
  };
}

// GET /categories - List all categories (public)
categories.get('/', async (c) => {
  const items = await db.query.categories.findMany({
    orderBy: (categories, { asc }) => [asc(categories.name)],
  });

  return c.json(items.map(formatCategoryResponse));
});

export default categories;
