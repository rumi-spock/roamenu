/**
 * What a dish contains, as fixed codes the AI picks from, so preferences match in every language.
 * The first fourteen are the EU's declarable allergens; the rest cover common dietary choices.
 */
export const dietaryTags = [
  'gluten',
  'crustaceans',
  'molluscs',
  'fish',
  'eggs',
  'dairy',
  'peanuts',
  'tree_nuts',
  'soy',
  'sesame',
  'celery',
  'mustard',
  'sulphites',
  'lupin',
  'meat',
  'pork',
  'beef',
  'poultry',
  'alcohol',
] as const;

export type DietaryTag = (typeof dietaryTags)[number];

/** What each tag covers, as the AI is told. Keep these precise: they decide what gets highlighted. */
export const dietaryTagDefinitions: Record<DietaryTag, string> = {
  gluten: 'wheat, barley, rye, spelt or oats, including bread, pasta, batter, breadcrumbs and most beer',
  crustaceans: 'prawns, shrimp, crab, lobster, langoustine, crayfish',
  molluscs: 'squid, octopus, cuttlefish, mussels, clams, oysters, scallops, snails',
  fish: 'any fish, including anchovies, tuna, salmon, cod and fish sauce',
  eggs: 'eggs, including mayonnaise, aioli, meringue and fresh egg pasta',
  dairy: 'milk from any animal, including butter, cream, cheese, yoghurt and ghee',
  peanuts: 'peanuts and peanut oil or sauce',
  tree_nuts: 'almonds, hazelnuts, walnuts, cashews, pecans, pistachios, macadamias, pine nuts',
  soy: 'soya beans, tofu, soy sauce, miso, edamame',
  sesame: 'sesame seeds, sesame oil, tahini',
  celery: 'celery and celeriac',
  mustard: 'mustard and mustard seeds',
  sulphites: 'wine, wine vinegar, dried fruit and other sulphite-preserved foods',
  lupin: 'lupin flour and lupin beans',
  meat: 'any meat from mammals or birds, including ham, bacon, sausage and meat stock',
  pork: 'pork, ham, bacon, chorizo, lard and other pig products',
  beef: 'beef and veal',
  poultry: 'chicken, turkey, duck and other birds',
  alcohol: 'alcoholic drinks, and dishes cooked with wine, beer or spirits',
};

/**
 * The choices offered as food preferences. Several cover more than one tag: a seafood preference
 * highlights fish, crustaceans and molluscs.
 */
export const preferenceCategories = {
  seafood: ['fish', 'crustaceans', 'molluscs'],
  fish: ['fish'],
  shellfish: ['crustaceans', 'molluscs'],
  dairy: ['dairy'],
  eggs: ['eggs'],
  gluten: ['gluten'],
  nuts: ['peanuts', 'tree_nuts'],
  peanuts: ['peanuts'],
  soy: ['soy'],
  sesame: ['sesame'],
  celery: ['celery'],
  mustard: ['mustard'],
  sulphites: ['sulphites'],
  lupin: ['lupin'],
  meat: ['meat', 'pork', 'beef', 'poultry'],
  pork: ['pork'],
  beef: ['beef'],
  poultry: ['poultry'],
  alcohol: ['alcohol'],
} as const satisfies Record<string, readonly DietaryTag[]>;

export type PreferenceCategory = keyof typeof preferenceCategories;

export function isDietaryTag(value: unknown): value is DietaryTag {
  return typeof value === 'string' && (dietaryTags as readonly string[]).includes(value);
}

export function isPreferenceCategory(value: unknown): value is PreferenceCategory {
  return typeof value === 'string' && Object.hasOwn(preferenceCategories, value);
}

/** The known tags in `value`, without repeats, or undefined when it is not a list (data from before tags). */
export function readDietaryTags(value: unknown): DietaryTag[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return [...new Set(value.filter(isDietaryTag))];
}

/** Tags to show on a dish: `meat` adds nothing when pork, beef or poultry already says which meat. */
export function displayDietaryTags(tags: readonly DietaryTag[]): DietaryTag[] {
  const specificMeat = tags.some((tag) => tag === 'pork' || tag === 'beef' || tag === 'poultry');
  return tags.filter((tag) => !(tag === 'meat' && specificMeat));
}
