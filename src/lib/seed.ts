// 預先匯入的現有產品（2026-11-29 提供的清單）。
// 只寫了月份的開封日，一律記成該月 1 號，並在備註註明。
import type { Product } from './types'

type SeedInput = Pick<Product, 'id' | 'brand' | 'name' | 'category'> & Partial<Product>

const base = (p: SeedInput): Product => ({
  size: '',
  price: null,
  source_url: '',
  image: null,
  image_status: null,
  status: 'in_use',
  purchased_at: null,
  opened_at: null,
  finished_at: null,
  pao_months: 12,
  barcode: '',
  rating: null,
  reaction: false,
  notes: '',
  ...p,
})

const MONTH_ONLY = '開封日只記到月份'

export const SEED_PRODUCTS: Product[] = [
  base({ id: 'p_20261129_s001', brand: "d'Alba", name: '防曬', category: '防曬', opened_at: '2026-01-01', notes: MONTH_ONLY }),
  base({ id: 'p_20261129_s002', brand: 'Beauty of Joseon', name: '潤色防曬 21W', category: '防曬', opened_at: '2026-10-10' }),
  base({ id: 'p_20261129_s003', brand: 'Canmake', name: '潤色妝前', category: '底妝', opened_at: '2025-08-01', notes: MONTH_ONLY }),
  base({ id: 'p_20261129_s004', brand: 'Chalotte', name: 'Chalotte', category: '其他', opened_at: '2025-08-01', notes: `${MONTH_ONLY}；品名與類別待補` }),
  base({ id: 'p_20261129_s005', brand: '肌膚之鑰', name: '妝前', category: '底妝', notes: '第三條' }),
  base({ id: 'p_20261129_s006', brand: '心機美妝', name: '妝前乳', category: '底妝', notes: '第三瓶' }),
  base({ id: 'p_20261129_s007', brand: 'Round Lab', name: '潤色素顏霜', category: '底妝', opened_at: '2026-06-01', notes: MONTH_ONLY }),
  base({ id: 'p_20261129_s008', brand: 'Fwee', name: '素顏霜（藍）', category: '底妝', opened_at: '2026-11-15' }),
  base({ id: 'p_20261129_s009', brand: 'Bioré', name: 'AQUA Rich 防曬', category: '防曬', opened_at: '2026-10-01' }),
  base({ id: 'p_20261129_s010', brand: 'Kiss Me', name: 'mommy 防曬', category: '防曬', opened_at: '2026-09-06' }),
  base({ id: 'p_20261129_s011', brand: 'Espoir', name: 'BB 霜', category: '底妝', opened_at: '2026-11-29' }),
]
