# Product images: policy, status and how to add official photos

## Policy

- Every real product should show an authentic photograph of the exact model.
- Only images we are entitled to store are stored: open licences (for example CC BY or CC BY-SA on Wikimedia Commons) or manufacturer
  images released to us in writing. Each image keeps its holder, licence, page URL, original file URL and retrieval date in `data/images.json`.
- An image that shows a related model is labelled "Representative image" and flagged by the validator. A product without a usable
  image shows a schematic marked as such. We never use generated or unrelated stock images.
- We do not bypass access controls. The probe script honours `robots.txt`, makes one request per page and skips blocked sites.

## Why most official photos are not stored yet

Searches on 2026-11-27 found no manufacturer that publishes terms letting a third-party marketplace store and redistribute product
photos. What was found:

| Manufacturer | What the public sources say | Contact named in sources (confirm it is current) |
|---|---|---|
| Universal Robots | Press materials are protected by copyright and available for authorised press use. Graphical-documentation terms require a copyright notice. | press office via the newsroom page |
| ABB | Media resources page refers questions to ABB Media Relations. German robotics imprint restricts use without express consent. | ABB Media Relations |
| FANUC | CRX flyers carry "All rights reserved". No press image terms found. | pr@fanuc.eu (from a 2018 release) |
| KUKA | Imprint: all content including images is protected. Press area offers high-resolution images for press. | press@kuka.com |
| Yaskawa | No image terms found. | robotics@yaskawa.eu |
| Doosan Robotics | No robotics press kit found. | MarketEU.robotics@doosan.com |
| Techman / OMRON | Trademark notice only. | tmsales@tm-robot.com |
| Epson | Press site attaches images to each release. | press.epson.eu |
| Stäubli, Kawasaki | Not researched. Stäubli's site blocks automated access, which was respected. | not researched |

## Current coverage and the demo-use decision

On 2026-11-27 the team decided to use official manufacturer product images for a private demonstration, accepting that usage terms are not confirmed. These images are marked `rights: demo_use_only`, show "© <holder>, official product image · Demo use only" under each picture, and raise a validator warning. **Obtain written permission, or replace them, before any public deployment.**

- Official images, stored locally (resized to 1400 px, about 1.7 MB in total), with source page and original URL recorded: UR3e, UR20, UR30; FANUC CRX-5iA, 10iA, 10iA/L, 20iA/L, 30iA (plus application photos for paint inspection, steering-wheel inspection and loading boxes); ABB GoFa, IRB 2600 (IRB 1200 shows the current Next Generation as a representative image); Yaskawa GP8, GP12; Epson GX8-B 650; Doosan A0509, M0609, M0617, M1013, M1509, H2017, H2515; Techman TM5-700, TM12, TM14 (plus TM5-900 and TM12 application photos).
- Open-licence exact-model photos: UR5e, UR16e, FANUC CRX-5iA (second photo), KUKA LBR iiwa 14.
- Only collected from public pages that allowed it: Stäubli's site blocks automated access (HTTP 403), which was respected, so TX2 models keep a representative image. KUKA, Kawasaki and several UR models have no image yet.
- Run `npm run catalogue:validate` for live numbers.

## Adding official photos once permission is given

1. Send each manufacturer the list of models (see `npm run catalogue:images -- --probe`, which records each official page and its
   preview image URL in `data/image-candidates.json` without downloading anything) and ask for written permission to store and
   display the images in a procurement marketplace, with the credit line they require.
2. Save the files they send, then register each one:

   ```
   npm run catalogue:images -- --register ./ur20.jpg --product sol-ur20 --credit "Universal Robots A/S" \
     --license "Written permission, ref 2026-12-01" --source https://www.universal-robots.com/products/ur20-1750/ \
     --rights manufacturer_media --note "Permission from press office, 1 Dec 2026"
   ```

3. `npm run catalogue:validate` checks the file exists, is at least 640 px wide, has provenance, and is not claimed as the exact photo of
   two different models.

## Request template

> Subject: Permission to display product images in an industrial automation marketplace
>
> We are building an independent marketplace that helps manufacturers compare industrial robots and the companies that integrate them.
> We would like to show your official product photographs of the models listed below next to their technical data, with a credit and a
> link to your product page. Please tell us whether we may store and display these images, which credit line to use, and any
> restrictions. Models: ...
