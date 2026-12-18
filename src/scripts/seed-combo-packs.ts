import mongoose from 'mongoose';
import { DBconnection } from '../database';
import Category from '../modules/category/category.model';
import SubCategory from '../modules/subcategory/subcategory.model';
import Product from '../modules/product/product.model';
import { serializeComboContentValue } from '../utils/combo-content';
import {
  deleteProductCatalogRefs,
  syncProductCatalogRefs,
} from '../modules/product/product-catalog.service';

type ComboItem = { sourceIdentifier: string; quantity: number };
type ComboDefinition = {
  name: string;
  sku: string;
  slug: string;
  subcategory: string;
  subcategorySlug: string;
  price: number;
  totalConstituentQuantity: number;
  description: string;
  items: ComboItem[];
};

export const COMBO_PACK_CATEGORY = { name: 'Combo Packs', slug: 'combo-packs' } as const;

export const COMBO_PACKS: ComboDefinition[] = [
  {
    name: 'The Startup Pack',
    sku: 'COMBO-001',
    slug: 'the-startup-pack',
    subcategory: 'Startup Essentials',
    subcategorySlug: 'startup-essentials',
    price: 599,
    totalConstituentQuantity: 62,
    description: 'Everything a new online seller needs to start packing and dispatching orders.',
    items: [
      { sourceIdentifier: 'DT_4x6_250', quantity: 1 },
      { sourceIdentifier: 'BOPP_48mmx65mtrx40mic', quantity: 1 },
      { sourceIdentifier: 'carrybag_12x11x5_TH', quantity: 20 },
      { sourceIdentifier: 'plain corrugated box 8x5x3', quantity: 20 },
      { sourceIdentifier: 'plain polybag 12x10', quantity: 20 },
    ],
  },
  {
    name: 'The Shipping Essentials Pack',
    sku: 'COMBO-002',
    slug: 'the-shipping-essentials-pack',
    subcategory: 'Shipping Essentials',
    subcategorySlug: 'shipping-essentials',
    price: 299,
    totalConstituentQuantity: 2,
    description: 'Essential sealing and shipping labels to keep your parcels ready for dispatch.',
    items: [
      { sourceIdentifier: 'DT_4x6_250', quantity: 1 },
      { sourceIdentifier: 'BOPP_72mmx65mtrx40mic', quantity: 1 },
    ],
  },
  {
    name: 'The Fashion Seller Pack',
    sku: 'COMBO-003',
    slug: 'the-fashion-seller-pack',
    subcategory: 'Fashion Packaging',
    subcategorySlug: 'fashion-packaging',
    price: 599,
    totalConstituentQuantity: 62,
    description: 'Everyday packaging essentials for clothing, accessories and boutique sellers.',
    items: [
      { sourceIdentifier: 'plain polybag 12x10', quantity: 20 },
      { sourceIdentifier: 'plain polybag 17x13', quantity: 20 },
      { sourceIdentifier: 'DT_4x6_250', quantity: 1 },
      { sourceIdentifier: 'BOPP_48mmx65mtrx40mic', quantity: 1 },
      { sourceIdentifier: 'carrybag_12x11x5_TH', quantity: 20 },
    ],
  },
  {
    name: 'The HORECA Pack',
    sku: 'COMBO-004',
    slug: 'the-horeca-pack',
    subcategory: 'HORECA Packaging',
    subcategorySlug: 'horeca-packaging',
    price: 499,
    totalConstituentQuantity: 72,
    description: 'Convenient packaging essentials for bakeries, cafés, snack brands and takeaway counters.',
    items: [
      { sourceIdentifier: 'food wrapping sheet', quantity: 50 },
      { sourceIdentifier: 'BOPP_48mmx65mtrx40mic', quantity: 1 },
      { sourceIdentifier: 'DT_3x5_250', quantity: 1 },
      { sourceIdentifier: 'carrybag_12x11x5_TH', quantity: 20 },
    ],
  },
];

export const buildComboOverviewFields = (
  combo: ComboDefinition,
  verifiedLabels: Map<string, string> = new Map(),
) => {
  const total = combo.items.reduce((sum, item) => sum + item.quantity, 0);
  if (total !== combo.totalConstituentQuantity) {
    throw new Error(`${combo.sku} constituent total is ${total}, expected ${combo.totalConstituentQuantity}`);
  }
  return combo.items.map((item, index) => ({
    key: `combo-content-${combo.sku.toLowerCase()}-${String(index + 1).padStart(2, '0')}`,
    // Exact catalogue matches are snapshotted as text; there is no runtime product dependency.
    label: verifiedLabels.get(item.sourceIdentifier) || item.sourceIdentifier,
    // Approved constituent photos are intentionally not invented by the seed.
    // Admin uploads add imageKey later through the existing product image service.
    value: serializeComboContentValue({ quantity: item.quantity }),
    visible: true,
  }));
};

const args = new Set(process.argv.slice(2));
const apply = args.has('--apply');
const dryRun = !apply || args.has('--dry-run');

const assertEnvironmentSafety = (): void => {
  if (process.env.NODE_ENV !== 'production') return;
  const approved = args.has('--allow-production') && process.env.CONFIRM_PRODUCTION_COMBO_SEED === 'YES';
  if (!approved) {
    throw new Error('Production seed refused. Explicitly pass --allow-production and CONFIRM_PRODUCTION_COMBO_SEED=YES after approval.');
  }
};

const findExistingProduct = async (combo: ComboDefinition) => {
  const matches = await Product.find({
    $or: [{ slug: combo.slug }, { product_id: combo.sku }],
  }).select('_id name slug product_id').lean().exec();
  if (matches.length > 1) {
    throw new Error(`${combo.sku} conflicts with multiple existing products; resolve slug/SKU uniqueness manually.`);
  }
  return matches[0];
};

const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const resolveVerifiedLabels = async (): Promise<Map<string, string>> => {
  const labels = new Map<string, string>();
  const identifiers = Array.from(new Set(COMBO_PACKS.flatMap((combo) => combo.items.map((item) => item.sourceIdentifier))));
  for (const identifier of identifiers) {
    const exact = new RegExp(`^${escapeRegex(identifier)}$`, 'i');
    const matches = await Product.find({
      $or: [{ product_id: exact }, { model: exact }, { name: exact }],
    }).select('name product_id model').lean().exec();
    const unique = Array.from(new Map(matches.map((match) => [String(match._id), match])).values());
    if (unique.length === 1 && unique[0].name) {
      labels.set(identifier, String(unique[0].name).trim());
      console.log(`[combo-seed] VERIFIED constituent ${identifier} -> ${unique[0].name}`);
    } else {
      console.log(`[combo-seed] KEEP source identifier ${identifier}: ${unique.length === 0 ? 'no exact catalogue match' : 'multiple exact matches'}.`);
    }
  }
  return labels;
};

async function main(): Promise<void> {
  assertEnvironmentSafety();
  COMBO_PACKS.forEach((combo) => buildComboOverviewFields(combo));
  console.log(`[combo-seed] mode=${dryRun ? 'DRY RUN' : 'APPLY'}; no existing product will be overwritten.`);
  await DBconnection();
  const verifiedLabels = await resolveVerifiedLabels();

  const categoryMatches = await Category.find({
    $or: [{ slug: COMBO_PACK_CATEGORY.slug }, { name: COMBO_PACK_CATEGORY.name }],
  }).exec();
  if (categoryMatches.length > 1) {
    throw new Error('Combo Packs category name/slug resolve to multiple records; resolve the conflict manually.');
  }
  let category = categoryMatches[0] || null;
  if (category && category.slug !== COMBO_PACK_CATEGORY.slug) {
    throw new Error(`Existing category ${category.name} does not use the required slug ${COMBO_PACK_CATEGORY.slug}.`);
  }
  if (!category) {
    console.log(`[combo-seed] CREATE category ${COMBO_PACK_CATEGORY.name} (${COMBO_PACK_CATEGORY.slug})`);
    if (!dryRun) category = await Category.create(COMBO_PACK_CATEGORY);
  } else {
    console.log(`[combo-seed] KEEP category ${category.name} (${category.slug})`);
  }

  const subcategories = new Map<string, mongoose.Types.ObjectId>();
  for (const combo of COMBO_PACKS) {
    if (subcategories.has(combo.subcategorySlug)) continue;
    const existingMatches = await SubCategory.find({
      $or: [{ slug: combo.subcategorySlug }, { name: combo.subcategory }],
    }).exec();
    if (existingMatches.length > 1) {
      throw new Error(`Subcategory ${combo.subcategory} name/slug resolve to multiple records.`);
    }
    const existing = existingMatches[0];
    if (existing) {
      if (existing.slug !== combo.subcategorySlug) {
        throw new Error(`Existing subcategory ${existing.name} does not use the required slug ${combo.subcategorySlug}.`);
      }
      if (category && String(existing.category || '') !== String(category._id)) {
        throw new Error(`Subcategory slug ${combo.subcategorySlug} belongs to a different category.`);
      }
      subcategories.set(combo.subcategorySlug, existing._id as mongoose.Types.ObjectId);
      console.log(`[combo-seed] KEEP subcategory ${existing.name} (${existing.slug})`);
      continue;
    }
    console.log(`[combo-seed] CREATE subcategory ${combo.subcategory} (${combo.subcategorySlug})`);
    if (!dryRun && category) {
      const created = await SubCategory.create({
        name: combo.subcategory,
        slug: combo.subcategorySlug,
        category: category._id,
        pack_sizes: [1],
      });
      subcategories.set(combo.subcategorySlug, created._id as mongoose.Types.ObjectId);
    }
  }

  for (const combo of COMBO_PACKS) {
    const existing = await findExistingProduct(combo);
    if (existing) {
      console.log(`[combo-seed] SKIP ${combo.sku}: existing product ${existing.name} (${existing.slug}); administrator data preserved.`);
      continue;
    }
    console.log(`[combo-seed] CREATE ${combo.sku} ${combo.name} at ₹${combo.price}; stock=0; images/tax/HSN/weight/dimensions unset.`);
    if (dryRun || !category) continue;
    const subCategoryId = subcategories.get(combo.subcategorySlug);
    if (!subCategoryId) throw new Error(`Missing subcategory ${combo.subcategorySlug}`);
    const payload = {
      name: combo.name,
      product_id: combo.sku,
      slug: combo.slug,
      category: category._id,
      sub_category: subCategoryId,
      price: combo.price,
      priceList: [{ number: 1, price: combo.price, stock_quantity: 0, discount: 0 }],
      description: combo.description,
      images: [],
      overview_fields: buildComboOverviewFields(combo, verifiedLabels),
      meta_title: `${combo.name} | Prem Packaging`,
      meta_description: combo.description,
    };
    const product = await Product.create(payload);
    try {
      await syncProductCatalogRefs(product._id, payload);
    } catch (error) {
      await Promise.allSettled([
        deleteProductCatalogRefs([product._id]),
        Product.deleteOne({ _id: product._id }).exec(),
      ]);
      throw error;
    }
  }

  console.log(`[combo-seed] ${dryRun ? 'Dry run complete; no writes made.' : 'Apply complete.'}`);
}

if (require.main === module) {
  main()
    .catch((error) => {
      console.error('[combo-seed] FAILED:', error instanceof Error ? error.message : error);
      process.exitCode = 1;
    })
    .finally(async () => {
      await mongoose.disconnect();
    });
}
