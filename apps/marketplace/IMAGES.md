# Product images: policy

- Only openly licensed photographs are stored (for example CC BY, CC BY-SA or CC0 on Wikimedia Commons). Each keeps its
  author, licence, page URL and retrieval date in `data/images.json`, and is listed in
  [image credits](../../docs/IMAGE_CREDITS.md).
- Manufacturer press or product photographs are **not** stored without written permission.
- A product without a licensed photograph shows a generic schematic, marked as such.
- An image that shows a related model is labelled "Representative image".
- No generated or unrelated stock images are presented as a product.

`npm run catalogue:validate -w @robo/marketplace` checks that every registered file exists and has provenance. The
tests fail if an image file is not in the registry or is not openly licensed.
