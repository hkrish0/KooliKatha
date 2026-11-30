import { PrismaClient, Prisma } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding database...');

  // Create a demo worker
  const worker = await prisma.worker.upsert({
    where: { phone: '9876543210' },
    update: {},
    create: {
      name: 'Raju Kumar',
      phone: '9876543210',
      language: 'hi',
    },
  });

  console.log(`  ✅ Worker created: ${worker.name} (${worker.id})`);

  // Helper to build dates relative to today
  const daysAgo = (n: number) => {
    const d = new Date();
    d.setDate(d.getDate() - n);
    return d;
  };

  // Create sample work logs
  const workLogs = [
    { workDate: daysAgo(1), hoursWorked: 8, dailyWage: 500, overtimeHours: 0, overtimeRate: 0, totalEarned: 500 },
    { workDate: daysAgo(2), hoursWorked: 9, dailyWage: 500, overtimeHours: 1, overtimeRate: 100, totalEarned: 600 },
    { workDate: daysAgo(3), hoursWorked: 8, dailyWage: 500, overtimeHours: 0, overtimeRate: 0, totalEarned: 500 },
    { workDate: daysAgo(4), hoursWorked: 10, dailyWage: 500, overtimeHours: 2, overtimeRate: 100, totalEarned: 700 },
    { workDate: daysAgo(5), hoursWorked: 8, dailyWage: 500, overtimeHours: 0, overtimeRate: 0, totalEarned: 500 },
    { workDate: daysAgo(8), hoursWorked: 8, dailyWage: 500, overtimeHours: 0, overtimeRate: 0, totalEarned: 500 },
    { workDate: daysAgo(9), hoursWorked: 8, dailyWage: 500, overtimeHours: 0, overtimeRate: 0, totalEarned: 500 },
    { workDate: daysAgo(10), hoursWorked: 8, dailyWage: 500, overtimeHours: 0, overtimeRate: 0, totalEarned: 500 },
  ];

  for (const log of workLogs) {
    await prisma.workLog.create({
      data: {
        workerId: worker.id,
        workDate: log.workDate,
        hoursWorked: log.hoursWorked,
        dailyWage: log.dailyWage,
        overtimeHours: log.overtimeHours,
        overtimeRate: log.overtimeRate,
        totalEarned: log.totalEarned,
      },
    });
  }

  console.log(`  ✅ Created ${workLogs.length} work logs`);

  // Create sample payments
  const payments = [
    { amount: 1500, paymentType: 'partial', paymentDate: daysAgo(3) },
    { amount: 500, paymentType: 'advance', paymentDate: daysAgo(7) },
    { amount: 1000, paymentType: 'partial', paymentDate: daysAgo(10) },
  ];

  for (const p of payments) {
    await prisma.payment.create({
      data: {
        workerId: worker.id,
        amount: p.amount,
        paymentType: p.paymentType,
        paymentDate: p.paymentDate,
      },
    });
  }

  console.log(`  ✅ Created ${payments.length} payments`);

  // Summary
  const totalEarned = workLogs.reduce((s, l) => s + l.totalEarned, 0);
  const totalPaid = payments.filter((p) => p.paymentType !== 'advance').reduce((s, p) => s + p.amount, 0);
  const totalAdvances = payments.filter((p) => p.paymentType === 'advance').reduce((s, p) => s + p.amount, 0);

  console.log('\n📊 Seed summary:');
  console.log(`   Total earned:  ₹${totalEarned}`);
  console.log(`   Payments:      ₹${totalPaid}`);
  console.log(`   Advances:      ₹${totalAdvances}`);
  console.log(`   Outstanding:   ₹${totalEarned - totalPaid - totalAdvances}`);
  console.log('\n✨ Seeding complete!');
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
