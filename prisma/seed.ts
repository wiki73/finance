import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const categories = [
  { name: "Продукты", color: "#5B8C51", icon: "🛒" },
  { name: "Кафе и рестораны", color: "#D9774E", icon: "☕" },
  { name: "Транспорт", color: "#4F7CAC", icon: "🚌" },
  { name: "Дом и быт", color: "#B08B57", icon: "🏠" },
  { name: "Подписки", color: "#8A6BBE", icon: "📺" },
  { name: "Разное", color: "#7A837C", icon: "✨" },
];

async function main() {
  for (const category of categories) {
    await prisma.category.upsert({
      where: { name: category.name },
      update: { color: category.color, icon: category.icon },
      create: category,
    });
  }

  console.log(`Seeded ${categories.length} base categories.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
