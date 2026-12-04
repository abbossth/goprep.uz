import '../load-env.js';
import { createPrismaClient, QuestionType, SkillType, TestType } from '../src/index.js';

const prisma = createPrismaClient();

async function seedPlans() {
  await prisma.plan.upsert({
    where: { slug: 'free' },
    update: {
      name: 'Free',
      priceUzs: 0,
      writingChecksPerWeek: 2,
      speakingMocksPerWeek: 1,
      tutorMessagesPerWeek: 25,
      liveSpeakingEnabled: false,
    },
    create: {
      slug: 'free',
      name: 'Free',
      priceUzs: 0,
      writingChecksPerWeek: 2,
      speakingMocksPerWeek: 1,
      tutorMessagesPerWeek: 25,
      liveSpeakingEnabled: false,
    },
  });

  await prisma.plan.upsert({
    where: { slug: 'pro' },
    update: {
      name: 'Pro',
      priceUzs: 99000,
      writingChecksPerWeek: 30,
      speakingMocksPerWeek: 15,
      tutorMessagesPerWeek: 500,
      liveSpeakingEnabled: true,
    },
    create: {
      slug: 'pro',
      name: 'Pro',
      priceUzs: 99000,
      writingChecksPerWeek: 30,
      speakingMocksPerWeek: 15,
      tutorMessagesPerWeek: 500,
      liveSpeakingEnabled: true,
    },
  });
}

async function seedBandConversionTables() {
  await prisma.bandConversionTable.deleteMany({});

  const listeningRows = [
    [39, 40, 9.0],
    [37, 38, 8.5],
    [35, 36, 8.0],
    [32, 34, 7.5],
    [30, 31, 7.0],
    [26, 29, 6.5],
    [23, 25, 6.0],
    [18, 22, 5.5],
    [16, 17, 5.0],
    [13, 15, 4.5],
    [10, 12, 4.0],
    [0, 9, 3.5],
  ];

  const academicReadingRows = [
    [39, 40, 9.0],
    [37, 38, 8.5],
    [35, 36, 8.0],
    [33, 34, 7.5],
    [30, 32, 7.0],
    [27, 29, 6.5],
    [23, 26, 6.0],
    [19, 22, 5.5],
    [15, 18, 5.0],
    [13, 14, 4.5],
    [10, 12, 4.0],
    [0, 9, 3.5],
  ];

  const gtReadingRows = [
    [40, 40, 9.0],
    [39, 39, 8.5],
    [37, 38, 8.0],
    [36, 36, 7.5],
    [34, 35, 7.0],
    [32, 33, 6.5],
    [30, 31, 6.0],
    [27, 29, 5.5],
    [23, 26, 5.0],
    [19, 22, 4.5],
    [15, 18, 4.0],
    [0, 14, 3.5],
  ];

  const data = [
    ...listeningRows.map(([minRaw, maxRaw, band]) => ({
      skill: SkillType.LISTENING,
      testType: TestType.ACADEMIC,
      minRaw: minRaw!,
      maxRaw: maxRaw!,
      band: band!,
    })),
    ...academicReadingRows.map(([minRaw, maxRaw, band]) => ({
      skill: SkillType.READING,
      testType: TestType.ACADEMIC,
      minRaw: minRaw!,
      maxRaw: maxRaw!,
      band: band!,
    })),
    ...gtReadingRows.map(([minRaw, maxRaw, band]) => ({
      skill: SkillType.READING,
      testType: TestType.GENERAL_TRAINING,
      minRaw: minRaw!,
      maxRaw: maxRaw!,
      band: band!,
    })),
  ];

  await prisma.bandConversionTable.createMany({ data });
}

async function seedSampleTests() {
  // 1. Sample Writing Task 1 (Original)
  await prisma.test.upsert({
    where: { slug: 'sample-writing-task-1-solar-uzbekistan' },
    update: {},
    create: {
      slug: 'sample-writing-task-1-solar-uzbekistan',
      title: '[Sample] Writing Task 1: Renewable Energy Share (2015–2025)',
      description: 'Original sample Academic Writing Task 1 comparing solar and wind electricity output.',
      skill: SkillType.WRITING,
      testType: TestType.ACADEMIC,
      durationSec: 1200,
      isSample: true,
      sections: {
        create: {
          orderIndex: 1,
          title: 'Task 1 Data Summary',
          passageText:
            'Data Table (Sample): Share of electricity generated from Solar vs Wind in three Central Asian pilot regions (2015, 2020, 2025): Region A Solar (4%, 11%, 24%), Wind (6%, 9%, 15%); Region B Solar (2%, 8%, 19%), Wind (3%, 5%, 10%); Region C Solar (5%, 14%, 28%), Wind (8%, 12%, 17%).',
          questions: {
            create: {
              orderIndex: 1,
              type: QuestionType.WRITING_PROMPT,
              prompt:
                'The table summarizes the percentage of electricity generated from solar and wind sources across three pilot regions between 2015 and 2025. Summarize the information by selecting and reporting the main features, and make comparisons where relevant. Write at least 150 words.',
            },
          },
        },
      },
    },
  });

  // 2. Sample Writing Task 2 (Original)
  await prisma.test.upsert({
    where: { slug: 'sample-writing-task-2-remote-university' },
    update: {},
    create: {
      slug: 'sample-writing-task-2-remote-university',
      title: '[Sample] Writing Task 2: Online University Degrees',
      description: 'Original sample Academic Writing Task 2 essay prompt.',
      skill: SkillType.WRITING,
      testType: TestType.ACADEMIC,
      durationSec: 2400,
      isSample: true,
      sections: {
        create: {
          orderIndex: 1,
          title: 'Task 2 Essay',
          questions: {
            create: {
              orderIndex: 1,
              type: QuestionType.WRITING_PROMPT,
              prompt:
                'Many universities now offer full degree programs online so students in smaller cities can study without relocating. Do the advantages of online higher education outweigh the disadvantages? Give reasons for your answer and include any relevant examples from your own knowledge or experience. Write at least 250 words.',
            },
          },
        },
      },
    },
  });

  // 3. Sample Speaking Set (Parts 1–3, Original)
  await prisma.test.upsert({
    where: { slug: 'sample-speaking-set-urban-life' },
    update: {},
    create: {
      slug: 'sample-speaking-set-urban-life',
      title: '[Sample] Speaking Mock: Daily Routine, Skills & Modern Cities',
      description: 'Original sample Speaking test covering Parts 1, 2, and 3.',
      skill: SkillType.SPEAKING,
      testType: TestType.ACADEMIC,
      durationSec: 840,
      isSample: true,
      sections: {
        create: [
          {
            orderIndex: 1,
            title: 'Part 1: Introduction & Daily Life',
            questions: {
              create: [
                {
                  orderIndex: 1,
                  type: QuestionType.SPEAKING_PART,
                  prompt: 'Do you prefer studying in the morning or late at night? Why?',
                },
                {
                  orderIndex: 2,
                  type: QuestionType.SPEAKING_PART,
                  prompt: 'How has public transport in your hometown changed over the past few years?',
                },
              ],
            },
          },
          {
            orderIndex: 2,
            title: 'Part 2: Cue Card (1 min prep, 2 min talk)',
            questions: {
              create: {
                orderIndex: 1,
                type: QuestionType.SPEAKING_PART,
                prompt:
                  'Describe a practical skill you learned outside school or university. You should say: what the skill is, how you learned it, why it was useful, and explain how you would teach it to a friend.',
              },
            },
          },
          {
            orderIndex: 3,
            title: 'Part 3: Discussion',
            questions: {
              create: [
                {
                  orderIndex: 1,
                  type: QuestionType.SPEAKING_PART,
                  prompt: 'Why do some practical skills remain valuable even as technology automates routine tasks?',
                },
                {
                  orderIndex: 2,
                  type: QuestionType.SPEAKING_PART,
                  prompt: 'Should secondary schools spend more time teaching digital literacy or traditional crafts?',
                },
              ],
            },
          },
        ],
      },
    },
  });

  // 4. Sample Reading Test (Original)
  await prisma.test.upsert({
    where: { slug: 'sample-reading-silk-road-irrigation' },
    update: {},
    create: {
      slug: 'sample-reading-silk-road-irrigation',
      title: '[Sample] Academic Reading: Karez Underground Irrigation',
      description: 'Original sample Reading passage with MCQ, T/F/NG, and Sentence Completion.',
      skill: SkillType.READING,
      testType: TestType.ACADEMIC,
      durationSec: 1200,
      isSample: true,
      sections: {
        create: {
          orderIndex: 1,
          title: 'Passage 1: Engineering Beneath Arid Plains',
          passageText:
            'Long before mechanized pumps transformed agriculture across Central Asia, desert communities engineered gently sloping underground tunnels known as karez systems to carry snowmelt from mountain foothills to distant oasis towns. Because the water flows beneath the surface, evaporation losses remain minimal even during peak July heat. Historical records indicate that maintenance guilds—often organized by extended families—cleaned vertical access shafts every spring to prevent silt buildup. Although modern concrete canals deliver higher peak volumes, hydrologists have recently renewed interest in karez networks because they rely purely on gravity and avoid depleting deep fossil aquifers.',
          questions: {
            create: [
              {
                orderIndex: 1,
                type: QuestionType.TRUE_FALSE_NOT_GIVEN,
                prompt: 'Karez tunnels lose large amounts of water through surface evaporation in July.',
                options: ['TRUE', 'FALSE', 'NOT GIVEN'],
                correctAnswer: 'FALSE',
                explanation: 'The passage states evaporation losses remain minimal because water flows beneath the surface.',
              },
              {
                orderIndex: 2,
                type: QuestionType.TRUE_FALSE_NOT_GIVEN,
                prompt: 'Every karez guild was funded directly by royal taxes.',
                options: ['TRUE', 'FALSE', 'NOT GIVEN'],
                correctAnswer: 'NOT GIVEN',
                explanation: 'The text mentions guilds organized by extended families, but gives no information about royal tax funding.',
              },
              {
                orderIndex: 3,
                type: QuestionType.MCQ,
                prompt: 'Why are modern hydrologists studying karez networks again?',
                options: [
                  'They use gravity without draining deep fossil aquifers',
                  'They are cheaper to build than all concrete roads',
                  'They require no spring maintenance at all',
                  'They freeze water during winter months',
                ],
                correctAnswer: 'They use gravity without draining deep fossil aquifers',
                explanation: 'The final sentence explains that karez rely purely on gravity and avoid depleting deep fossil aquifers.',
              },
              {
                orderIndex: 4,
                type: QuestionType.SENTENCE_COMPLETION,
                prompt: 'Complete with ONE WORD from the passage: Maintenance guilds cleared vertical shafts each spring to stop ____ buildup.',
                correctAnswer: 'silt',
                explanation: 'Directly stated: "cleaned vertical access shafts every spring to prevent silt buildup."',
              },
            ],
          },
        },
      },
    },
  });

  // 5. Sample Listening Test (Original)
  await prisma.test.upsert({
    where: { slug: 'sample-listening-campus-library-orientation' },
    update: {},
    create: {
      slug: 'sample-listening-campus-library-orientation',
      title: '[Sample] Listening Practice: Innovation Library Orientation',
      description: 'Original sample Listening section with transcript fallback for local testing.',
      skill: SkillType.LISTENING,
      testType: TestType.ACADEMIC,
      durationSec: 600,
      isSample: true,
      sections: {
        create: {
          orderIndex: 1,
          title: 'Section 1: University Library Registration',
          passageText:
            'Transcript (Sample Audio Script): "Welcome to the Tashkent Tech Hub Library. Our quiet study pods on Floor 3 open at 8:00 AM and close at 10:30 PM on weekdays. To reserve a pod, scan your student card at the kiosk near the North Entrance—please note the maximum booking is two hours per day. Printing credits cost 500 UZS per page, and you can top up online using your student ID."',
          metadata: { sampleAudioNotice: 'Use TTS or upload custom MP3 in Admin Panel; script provided for local testing.' },
          questions: {
            create: [
              {
                orderIndex: 1,
                type: QuestionType.NOTE_COMPLETION,
                prompt: 'Quiet study pods are located on Floor ____.',
                correctAnswer: '3',
                explanation: 'Speaker states pods are on Floor 3.',
              },
              {
                orderIndex: 2,
                type: QuestionType.NOTE_COMPLETION,
                prompt: 'Maximum daily pod reservation is ____ hours.',
                correctAnswer: '2',
                explanation: 'Maximum booking is two hours per day (accepts 2 or two).',
              },
              {
                orderIndex: 3,
                type: QuestionType.MCQ,
                prompt: 'Where is the reservation kiosk located?',
                options: ['Near the North Entrance', 'Inside the Cafeteria', 'On the Roof Terrace', 'At the South Gate'],
                correctAnswer: 'Near the North Entrance',
                explanation: 'Speaker says the kiosk is near the North Entrance.',
              },
            ],
          },
        },
      },
    },
  });
}

async function main() {
  await seedPlans();
  await seedBandConversionTables();
  await seedSampleTests();
  console.log('GoPrep.uz seed completed successfully.');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
