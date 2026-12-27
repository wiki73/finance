import {
  DEFAULT_CATEGORY_NAME,
  FOOD_CATEGORY_NAME,
  findFoodGroupDefinition,
} from "@/lib/categories/constants";
import type {
  ClassificationCategory,
  ClassificationInput,
  ClassificationResult,
  ClassifiedItem,
} from "@/lib/ai/types";

type CategoryRule = {
  name: string;
  pattern: RegExp;
};

/// Ordered: more specific categories win over the generic «Еда» match.
const CATEGORY_RULES: CategoryRule[] = [
  {
    name: "Подписки",
    pattern:
      /подписк|яндекс\s*плюс|я\.?плюс|spotify|netflix|kinopoisk|кинопоиск|\bivi\b|okko|apple\s*(?:music|tv|one)|youtube\s*premium|telegram\s*premium|patreon|boosty/i,
  },
  {
    name: "Сервисы",
    pattern:
      /мобильн(?:ая|ой)\s*связ|сотов(?:ая|ой)\s*связ|интернет|тариф|связь|т-?банк|тинькоф|сбербанк|сбер(?![а-яё])|альфа-?банк|втб|впн|vpn|хостинг|домен|сервер|облак|cloud/i,
  },
  {
    name: "Кафе и рестораны",
    pattern:
      /кафе|кофейн|кофе(?!\s*вар)|ресторан|бар(?![а-яё])|пицц|суши|ролл(?:ы|ов)?|фастфуд|фудкорт|столов(?:ая|ой)|пекарн|булочн|кондитерск|макдоналд|вкусно\s*и\s*точка|\bkfc\b|burger|шаурм|блинн|азиатск|доставка\s*ед(?:ы|а)/i,
  },
  {
    name: "Транспорт",
    pattern:
      /такси|метро|автобус|троллейбус|трамвай|электричк|электропоезд|пригородн|бензин|азс(?![а-яё])|заправк|парковк|каршер|каршеринг|проездн|билет(?:ы|а)?\s*(?:на|в)\s*(?:метро|автобус)|ржд|жд\s*билет|самокат(?!.*лавк)|велопрокат|шеринг/i,
  },
  {
    name: "Дом и быт",
    pattern:
      /жкх|квартплат|коммунал|аренд|ипотек|ремонт|мебел|посу[д|т]|матрас|ламп(?:а|ы|очк)|обои|сантехник|уборк|клининг|хозяйственн|товар(?:ы)?\s*для\s*дома|строительн|дачн|сад(?:а|у)?\s*и\s*огород/i,
  },
  {
    name: FOOD_CATEGORY_NAME,
    pattern:
      /пят[её]рочк|перекр[её]ст|магнит(?!.*(?:связ|телеком))|вкусвилл|лента(?![а-яё])|дикси|ашан|самокат(?!.*(?:шеринг|карш))|яндекс\s*лавк|продукт(?:ы|ов|овый)?|супермаркет|гипермаркет|продовольствен|молок|кефир|хлеб|мясо|кур(?:иц|ин)|свинин|говядин|фарш|колбас|сосиск|сыр|творог|йогурт|овощ|фрукт|яблок|банан|картоф|помидор|огурц|морков|капуст|ягод|зелен|макарон|круп(?:а|ы)|рис|греч|мук(?:а|и)|сахар|соль|масло|чай|кофе\s*в\s*з[её]рн|конфет|шоколад|печен|торт|морожен|напит|сок(?![а-яё])|вода(?![а-яё])|пиво|вино/i,
  },
];

/// Product-group rules. First match wins; order from specific to generic.
const FOOD_GROUP_RULES: Array<{ name: string; pattern: RegExp }> = [
  {
    name: "Не еда",
    pattern:
      /зажигалк|батарейк|бумаг(?:а|и)?\s*туалет|туалетн(?:ая|ой)\s*бумаг|салфетк|полотенц(?:е|а)\s*бумаж|порош(?:ок|ка)|гель\s*для|шампун|мыло|зубн(?:ая|ой)\s*паст|щетк|пакет(?:ы|ов)?\s*(?:мусор|фасов)|мусорн|губк(?:а|и)|тряпк|перчатк|моющ|чистящ|освежител|корм\s*для|наполнител|кошач(?:ий|его)\s*наполнит|средств(?:о|а)\s*для|бытов/i,
  },
  {
    name: "Заморозка",
    pattern: /замороз|заморож|пельмен|вареник|наггетс|морожен(?:ое|ый)\s*полуфабр|полуфабрикат(?:ы)?\s*заморож/i,
  },
  {
    name: "Готовая еда",
    pattern:
      /готов(?:ая|ое|ый|ые)\s*(?:еда|блюдо|салат|обед|ужин)|салат(?:ы|а)?(?![а-яё])|суши|ролл(?:ы|ов)?|пицц|бургер|шаурм|бутерброд|сэндвич|суп(?![а-яё])|борщ|котлет(?:ы|а)?\s*готов|пюре\s*готов|кулинари/i,
  },
  {
    name: "Мясо и рыба",
    pattern:
      /мясо|говядин|свинин|баранин|телятин|куриц|кур(?:иное|иный|иная|иные)|индейк|ут(?:ка|иное|иный)|гус(?:ь|ятина)|фарш|колбас|сосиск|сардельк|бекон|ветчин|буженин|карбонад|шейк|окорок|грудинк|рыб(?:а|ы|ное|ный)|лосос|семг(?:а|и)|форел|тунец|треск|минтай|сельд|скумбри|горбуш|креветк|морепродукт|кальмар|мидии|икра(?![а-яё])|консерв(?:ы)?\s*(?:рыбн|мясн)|паштет/i,
  },
  {
    name: "Молочные продукты",
    pattern:
      /молок|кефир|ряженк|простокваш|айран|сыр(?![а-яё])|сырок|творог|йогурт|сметан|сливк|масло\s*сливочн|маргарин|спред|брынз|моцарелл|пармезан|глазированн(?:ый|ые)\s*сырок|лактоз|бифид|актимел|активиа|питьев(?:ой|ые)\s*йогурт/i,
  },
  {
    name: "Хлеб и выпечка",
    pattern:
      /хлеб|батон|булк|багет|лаваш|пита(?![а-яё])|чиабатт|бородинск|ржано|пшеничн(?:ый|ые)\s*(?:хлеб|батон)|выпечк|круассан|пирог|пирож|пончик|блин|оладь|вафл|пряник|кекс|маффин|рулет\s*с(?![а-яё])/i,
  },
  {
    name: "Напитки",
    pattern:
      /вода\s*(?:питьев|минерал|газиров)|минеральн|газиров|лимонад|сок(?![а-яё])|нектар|морс|компот|квас|пиво|сидр|вино|шампан|водк|коньяк|виски|ром(?![а-яё])|джин(?![а-яё])|ликер|настойк|энергетик|кола(?![а-яё])|пепси|спрайт|фанта|тоник|смузи|кокосов(?:ое)?\s*молок|растительн(?:ое)?\s*молок|чай\s*холодн|кофе\s*холодн/i,
  },
  {
    name: "Овощи и фрукты",
    pattern:
      /овощ|фрукт|яблок|груш|банан|апельсин|мандарин|лимон|лайм|виноград|персик|абрикос|слив|вишн|черешн|арбуз|дын|киви|ананас|манго|авокадо|ягод|клубник|малин|черник|голубик|смородин|картоф|помидор|томат|огурц|лук(?![а-яё])|чеснок|морков|свекл|капуст|брокколи|цветн(?:ая)?\s*капуст|кабач|баклажан|перец\s*(?:болгар|сладк)|редис|редьк|тыкв|шпинат|салат\s*листов|зелен|петрушк|укроп|базилик|гриб|шампиньон|имбир|сельдерей|спарж/i,
  },
  {
    name: "Бакалея",
    pattern:
      /макарон|спагетти|паста(?![а-яё])|лапш|рис(?![а-яё])|греч|круп(?:а|ы)|пшен|перлов|овсян|геркулес|хлопья|мук(?:а|и)|сахар|соль|сода|разрыхлител|дрожж|масло\s*(?:растит|подсолн|оливков)|семеч|сем\.|орех|сухофрукт|изюм|курага|чернослив|фасол|горох|чечевиц|нут(?![а-яё])|консерв|тушенк|соус|кетчуп|майонез|горчиц|уксус|специ|приправ|бульон|кубик|чай(?![а-яё])|кофе\s*(?:в\s*з[её]рн|молот|раствор)|какао|шоколадн(?:ая)?\s*паста|мед(?![а-яё])|варень|джем|паштет\s*овощ/i,
  },
  {
    name: "Сладости",
    pattern:
      /конфет|шоколад|карамел|ирис(?:к|а)?(?![а-яё])|мармелад|зефир|пастил|халв|нуга|вафл|печен|пряник|торт|пирожн|эклер|профитрол|тирамису|чизкейк|десерт|морожен|сгущен|джем|варень|мед(?![а-яё])|сахарн(?:ая)?\s*ват|батончик|сникерс|марс(?![а-яё])|twix|kitkat/i,
  },
];

function normalizeText(value: string): string {
  return value
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase("ru-RU");
}

function findCategoryByName(
  categories: ClassificationCategory[],
  name: string,
): ClassificationCategory | null {
  const normalized = normalizeText(name);
  return (
    categories.find((category) => normalizeText(category.name) === normalized) ??
    null
  );
}

export function matchFoodGroupByName(
  name: string,
  foodGroups: Array<{ id: string; name: string }>,
): { id: string; name: string } | null {
  const normalized = normalizeText(name);
  return (
    foodGroups.find((group) => normalizeText(group.name) === normalized) ?? null
  );
}

export function matchFoodGroupNameForItem(itemName: string): string | null {
  return matchFoodGroupRule(itemName);
}

function matchFoodGroupRule(itemName: string): string | null {
  const text = normalizeText(itemName);
  for (const rule of FOOD_GROUP_RULES) {
    if (rule.pattern.test(text)) return rule.name;
  }
  return null;
}

function classifyItemsByRules(
  input: ClassificationInput,
  categoryName: string | null,
): ClassifiedItem[] {
  const isFood =
    categoryName === FOOD_CATEGORY_NAME || input.currentCategoryName === FOOD_CATEGORY_NAME;
  if (!isFood || input.foodGroups.length === 0) return [];

  const items: ClassifiedItem[] = [];
  for (const item of input.items) {
    const groupName = matchFoodGroupRule(item.name);
    if (!groupName) continue;
    const definition = findFoodGroupDefinition(groupName);
    if (!definition) continue;
    const group = matchFoodGroupByName(definition.name, input.foodGroups);
    if (!group) continue;
    items.push({ index: item.index, foodGroupId: group.id, foodGroupName: group.name });
  }
  return items;
}

export function pickRuleCategory(
  text: string,
  categories: ClassificationCategory[],
): ClassificationCategory | null {
  for (const rule of CATEGORY_RULES) {
    if (!rule.pattern.test(text)) continue;
    const category = findCategoryByName(categories, rule.name);
    if (category) return category;
  }
  return null;
}

/// Deterministic category suggestion for the quick-add form and for the
/// rules-first path in the service layer. No external calls are made.
export function suggestCategoryByRules(
  merchant: string | null | undefined,
  note: string | null | undefined,
  categories: ClassificationCategory[],
): { category: ClassificationCategory; confidence: number; reason: string } | null {
  const text = normalizeText(`${merchant ?? ""} ${note ?? ""}`);
  if (!text) return null;
  const category = pickRuleCategory(text, categories);
  if (!category) return null;
  return {
    category,
    confidence: 0.72,
    reason: `Категория «${category.name}» подобрана по ключевым словам`,
  };
}

/// Fast, deterministic fallback used when Polza.ai is not configured, the
/// request fails, or the model returns something that cannot be validated.
export function classifyWithRules(input: ClassificationInput): ClassificationResult {
  const text = normalizeText(`${input.merchant} ${input.note ?? ""}`);
  let matched = input.mayChangeCategory
    ? pickRuleCategory(text, input.categories)
    : null;

  // Unknown merchant but an obvious grocery basket (milk, bread, meat, …):
  // the line items themselves are enough to classify the expense as food.
  if (!matched && input.mayChangeCategory && input.items.length > 0) {
    const foodMatches = input.items.filter((item) => {
      const group = matchFoodGroupRule(item.name);
      return group !== null && group !== "Не еда";
    }).length;
    if (foodMatches >= Math.min(2, input.items.length)) {
      matched = findCategoryByName(input.categories, FOOD_CATEGORY_NAME);
    }
  }

  const fallback =
    input.mayChangeCategory
      ? findCategoryByName(input.categories, DEFAULT_CATEGORY_NAME)
      : null;
  const category = matched ?? fallback;
  const finalName = category?.name ?? input.currentCategoryName;

  return {
    categoryId: category?.id ?? null,
    categoryName: category?.name ?? null,
    confidence: matched ? 0.55 : category ? 0.2 : null,
    reason: matched
      ? `Категория «${matched.name}» подобрана по ключевым словам`
      : "Не удалось уверенно определить категорию по ключевым словам",
    items: classifyItemsByRules(input, finalName),
    source: "rules",
    model: null,
    costRub: null,
  };
}

export function matchFoodGroupForItem(
  itemName: string,
  foodGroups: Array<{ id: string; name: string }>,
): { id: string; name: string } | null {
  const ruleName = matchFoodGroupRule(itemName);
  if (!ruleName) return null;
  return matchFoodGroupByName(ruleName, foodGroups);
}
