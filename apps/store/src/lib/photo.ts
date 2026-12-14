/** Shopify's image servers resize on request. */
export const sized = (url: string, width: number) => (url.includes("cdn.shopify.com") ? `${url}${url.includes("?") ? "&" : "?"}width=${width}` : url);
