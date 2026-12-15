import 'dotenv/config'
import { PrismaClient } from '@prisma/client'
import { seedDatabase } from '../src/lib/seedDatabase.js'

const prisma = new PrismaClient()

seedDatabase(prisma)
  .then(() => {
    console.log('Seeded initial BizFlow AI data successfully.')
  })
  .catch((error) => {
    console.error('Failed to seed database:', error)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
