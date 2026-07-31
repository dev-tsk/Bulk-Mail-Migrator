/**
 * Parse page / limit query params and return safe, bounded values.
 */
export function parsePagination(query: Record<string, unknown>) {
  const page = Math.max(1, Number(query["page"]) || 1);
  const limit = Math.min(200, Math.max(1, Number(query["limit"]) || 50));
  const offset = (page - 1) * limit;
  return { page, limit, offset };
}

/**
 * Standard paginated envelope — matches the OpenAPI PaginationMeta contract:
 * { items: T[], pagination: { total, page, limit, totalPages } }
 */
export function paginated<T>(data: T[], page: number, limit: number, total: number) {
  return {
    items: data,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  };
}
