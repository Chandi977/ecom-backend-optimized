import { Response } from 'express';
import Product from '../product/product.model';
import { SearchQueryLog, ProductViewLog } from './demand-signal.model';
import { commonResponse } from '../../utils/response';
import { IAuthRequest } from '../../types';
import { logger } from '../../utils/logger';

const windowFilter = (req: IAuthRequest) => {
  const days = parseInt(String(req.query.days ?? '30'), 10);
  const safeDays = Number.isFinite(days) && days > 0 ? Math.min(days, 365) : 30;
  return { createdAt: { $gte: new Date(Date.now() - safeDays * 24 * 60 * 60 * 1000) } };
};

// POST /demand/track/search — public (optionalAuth). Fire-and-forget friendly.
export const trackSearch = async (req: IAuthRequest, res: Response): Promise<void> => {
  try {
    const query = String(req.body?.query ?? '').trim();
    if (!query) {
      res.status(400).json(commonResponse('query is required', false));
      return;
    }
    const resultsCount = Number(req.body?.resultsCount) || 0;

    await SearchQueryLog.create({
      query,
      resultsCount,
      zeroResults: resultsCount === 0,
      source: req.body?.source ? String(req.body.source) : undefined,
      userId: req.user,
    });

    res.status(201).json(commonResponse('ok', true));
  } catch (error) {
    logger.warn('trackSearch error', { error: error instanceof Error ? error.message : 'Unknown' });
    // Never fail the customer flow for a tracking call.
    res.status(200).json(commonResponse('ok', true));
  }
};

// POST /demand/track/view — public (optionalAuth).
export const trackProductView = async (req: IAuthRequest, res: Response): Promise<void> => {
  try {
    const productId = String(req.body?.productId ?? '').trim();
    if (!productId) {
      res.status(400).json(commonResponse('productId is required', false));
      return;
    }

    await ProductViewLog.create({
      productId,
      productName: req.body?.productName ? String(req.body.productName) : undefined,
      category: req.body?.category ? String(req.body.category) : undefined,
      source: req.body?.source ? String(req.body.source) : undefined,
      userId: req.user,
    });

    res.status(201).json(commonResponse('ok', true));
  } catch (error) {
    logger.warn('trackProductView error', { error: error instanceof Error ? error.message : 'Unknown' });
    res.status(200).json(commonResponse('ok', true));
  }
};

// GET /demand/top-products — public storefront view. Resolves the most-searched terms
// to real product IDs so the homepage can feature what shoppers actually look for.
export const getTopSearchedProducts = async (req: IAuthRequest, res: Response): Promise<void> => {
  try {
    const limit = Math.min(Math.max(parseInt(String(req.query.limit ?? '8'), 10) || 8, 1), 16);
    const match = windowFilter(req);

    const searches = await SearchQueryLog.aggregate([
      { $match: match },
      { $group: { _id: '$query', searches: { $sum: 1 } } },
      { $sort: { searches: -1 } },
      { $limit: 25 },
    ]) as Array<{ _id: string; searches: number }>;

    // Drop test/bot noise: very short strings and anything with markup or punctuation.
    const clean = searches.filter(
      (row) => typeof row._id === 'string' && row._id.trim().length >= 2 && /^[\w\s\-.&]+$/.test(row._id.trim())
    );

    if (!clean.length) {
      res.status(200).json(commonResponse('No search signals yet', true, { productIds: [], topSearches: [] }));
      return;
    }

    const scores = new Map<string, number>();
    await Promise.all(clean.map(async (row) => {
      const safe = row._id.trim().replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
      const matches = await Product.find({
        $or: [
          { name: { $regex: safe, $options: 'i' } },
          { product_id: row._id.trim() },
          { slug: { $regex: safe, $options: 'i' } },
          { model: { $regex: safe, $options: 'i' } },
        ],
      }).select('_id').limit(6).lean();

      matches.forEach((product, index) => {
        const id = String(product._id);
        // Earlier matches are more relevant; weight them above later ones.
        scores.set(id, (scores.get(id) ?? 0) + row.searches / (index + 1));
      });
    }));

    const productIds = [...scores.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([id]) => id);

    res.status(200).json(commonResponse('Top searched products fetched', true, {
      productIds,
      topSearches: clean.slice(0, 10).map((row) => ({ query: row._id.trim(), searches: row.searches })),
    }));
  } catch (error) {
    logger.warn('getTopSearchedProducts error', { error: error instanceof Error ? error.message : 'Unknown' });
    // Never break the storefront for a merchandising signal.
    res.status(200).json(commonResponse('Top searched products fetched', true, { productIds: [], topSearches: [] }));
  }
};

// GET /demand/signals — admin-only aggregated view to drive stocking/featuring decisions.
export const getDemandSignals = async (req: IAuthRequest, res: Response): Promise<void> => {
  try {
    const match = windowFilter(req);

    const [topSearches, zeroResultSearches, topViewedProducts, trendingCategories] = await Promise.all([
      SearchQueryLog.aggregate([
        { $match: match },
        { $group: { _id: '$query', searches: { $sum: 1 }, avgResults: { $avg: '$resultsCount' } } },
        { $sort: { searches: -1 } },
        { $limit: 25 },
      ]),
      SearchQueryLog.aggregate([
        { $match: { ...match, zeroResults: true } },
        { $group: { _id: '$query', searches: { $sum: 1 } } },
        { $sort: { searches: -1 } },
        { $limit: 25 },
      ]),
      ProductViewLog.aggregate([
        { $match: match },
        {
          $group: {
            _id: '$productId',
            views: { $sum: 1 },
            productName: { $first: '$productName' },
            category: { $first: '$category' },
          },
        },
        { $sort: { views: -1 } },
        { $limit: 25 },
      ]),
      ProductViewLog.aggregate([
        { $match: { ...match, category: { $ne: null } } },
        { $group: { _id: '$category', views: { $sum: 1 } } },
        { $sort: { views: -1 } },
        { $limit: 15 },
      ]),
    ]);

    res.status(200).json(
      commonResponse('Demand signals fetched', true, {
        topSearches,
        zeroResultSearches,
        topViewedProducts,
        trendingCategories,
      })
    );
  } catch (error) {
    logger.error('getDemandSignals error', { error: error instanceof Error ? error.message : 'Unknown' });
    res.status(500).json(commonResponse('Internal server error.', false));
  }
};
