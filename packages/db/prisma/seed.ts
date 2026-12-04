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

async function replaceSections(
  testId: string,
  sections: Array<{
    orderIndex: number;
    title: string;
    passageText?: string;
    imageUrl?: string;
    metadata?: Record<string, unknown>;
    questions: Array<{
      orderIndex: number;
      type: QuestionType;
      prompt: string;
      options?: unknown;
      correctAnswer?: unknown;
      acceptedVariants?: unknown;
      explanation?: string;
    }>;
  }>,
) {
  const existingAnswers = await prisma.answer.count({
    where: { question: { section: { testId } } },
  });
  if (existingAnswers > 0) {
    // Do not wipe sample test sections if real user answers already reference those question IDs.
    return;
  }

  await prisma.section.deleteMany({ where: { testId } });
  for (const sec of sections) {
    await prisma.section.create({
      data: {
        testId,
        orderIndex: sec.orderIndex,
        title: sec.title,
        passageText: sec.passageText,
        imageUrl: sec.imageUrl,
        metadata: sec.metadata as object | undefined,
        questions: {
          create: sec.questions.map((q) => ({
            orderIndex: q.orderIndex,
            type: q.type,
            prompt: q.prompt,
            options: q.options as object | undefined,
            correctAnswer: q.correctAnswer as object | undefined,
            acceptedVariants: q.acceptedVariants as object | undefined,
            explanation: q.explanation,
          })),
        },
      },
    });
  }
}

async function seedSampleTests() {
  // 1a. Sample Academic Writing Task 1 (with chart SVG)
  const w1 = await prisma.test.upsert({
    where: { slug: 'sample-writing-task-1-solar-uzbekistan' },
    update: {
      title: '[Sample] Writing Task 1 (Academic): Renewable Energy Share (2015–2025)',
    },
    create: {
      slug: 'sample-writing-task-1-solar-uzbekistan',
      title: '[Sample] Writing Task 1 (Academic): Renewable Energy Share (2015–2025)',
      description: 'Original sample Academic Writing Task 1 comparing solar and wind electricity output.',
      skill: SkillType.WRITING,
      testType: TestType.ACADEMIC,
      durationSec: 1200,
      isSample: true,
    },
  });

  await replaceSections(w1.id, [
    {
      orderIndex: 1,
      title: 'Task 1 Chart & Data Summary',
      imageUrl: '/samples/writing-t1-solar-chart.svg',
      passageText:
        'Data Table (Sample): Share of electricity generated from Solar vs Wind in three Central Asian pilot regions (2015, 2020, 2025): Region A Solar (4%, 11%, 24%), Wind (6%, 9%, 15%); Region B Solar (2%, 8%, 19%), Wind (3%, 5%, 10%); Region C Solar (5%, 14%, 28%), Wind (8%, 12%, 17%).',
      questions: [
        {
          orderIndex: 1,
          type: QuestionType.WRITING_PROMPT,
          prompt:
            'The bar chart and table summarize the percentage of electricity generated from solar and wind sources across three pilot regions between 2015 and 2025. Summarize the information by selecting and reporting the main features, and make comparisons where relevant. Write at least 150 words.',
        },
      ],
    },
  ]);

  // 1b. Sample General Training Writing Task 1 (Letter)
  const w1Gt = await prisma.test.upsert({
    where: { slug: 'sample-writing-task-1-gt-letter' },
    update: {},
    create: {
      slug: 'sample-writing-task-1-gt-letter',
      title: '[Sample] Writing Task 1 (General Training): Library Study Room Letter',
      description: 'Original sample General Training Task 1 semi-formal letter.',
      skill: SkillType.WRITING,
      testType: TestType.GENERAL_TRAINING,
      durationSec: 1200,
      isSample: true,
    },
  });

  await replaceSections(w1Gt.id, [
    {
      orderIndex: 1,
      title: 'Task 1 Letter Prompt',
      questions: [
        {
          orderIndex: 1,
          type: QuestionType.WRITING_PROMPT,
          prompt:
            'You recently used a local community library to prepare for an important exam, but noisy repairs made it hard to concentrate. Write a letter to the library manager. In your letter: explain when you visited and why, describe the problem you experienced, and suggest practical improvements for the future. Write at least 150 words.',
        },
      ],
    },
  ]);

  // 2. Sample Writing Task 2 (Original)
  const w2 = await prisma.test.upsert({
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
    },
  });

  await replaceSections(w2.id, [
    {
      orderIndex: 1,
      title: 'Task 2 Essay',
      questions: [
        {
          orderIndex: 1,
          type: QuestionType.WRITING_PROMPT,
          prompt:
            'Many universities now offer full degree programs online so students in smaller cities can study without relocating. Do the advantages of online higher education outweigh the disadvantages? Give reasons for your answer and include any relevant examples from your own knowledge or experience. Write at least 250 words.',
        },
      ],
    },
  ]);

  // 3. Full Speaking Mock Set (Parts 1-3: 4 + 1 + 3 questions)
  const sp = await prisma.test.upsert({
    where: { slug: 'sample-speaking-set-urban-life' },
    update: {},
    create: {
      slug: 'sample-speaking-set-urban-life',
      title: '[Sample] Speaking Mock: Daily Routine, Skills & Modern Cities',
      description: 'Original full Speaking test covering Part 1 (4 questions), Part 2 cue card, and Part 3 (3 questions).',
      skill: SkillType.SPEAKING,
      testType: TestType.ACADEMIC,
      durationSec: 840,
      isSample: true,
    },
  });

  await replaceSections(sp.id, [
    {
      orderIndex: 1,
      title: 'Part 1: Introduction & Daily Life',
      metadata: { part: 'PART_1', maxSecondsPerQuestion: 45 },
      questions: [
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
        {
          orderIndex: 3,
          type: QuestionType.SPEAKING_PART,
          prompt: 'What kind of music or podcasts do you listen to while commuting?',
        },
        {
          orderIndex: 4,
          type: QuestionType.SPEAKING_PART,
          prompt: 'Do you like spending weekends outdoors or staying at home? Why?',
        },
      ],
    },
    {
      orderIndex: 2,
      title: 'Part 2: Cue Card (1 min prep, 2 min talk)',
      metadata: { part: 'PART_2', prepSeconds: 60, talkSeconds: 120 },
      questions: [
        {
          orderIndex: 1,
          type: QuestionType.SPEAKING_PART,
          prompt:
            'Describe a practical skill you learned outside school or university. You should say: what the skill is, how you learned it, why it was useful, and explain how you would teach it to a friend.',
        },
      ],
    },
    {
      orderIndex: 3,
      title: 'Part 3: Two-Way Discussion',
      metadata: { part: 'PART_3', maxSecondsPerQuestion: 60 },
      questions: [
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
        {
          orderIndex: 3,
          type: QuestionType.SPEAKING_PART,
          prompt: 'How can governments encourage lifelong learning among working adults?',
        },
      ],
    },
  ]);

  // 4. Sample Reading Test covering all Reading QuestionTypes
  const rd = await prisma.test.upsert({
    where: { slug: 'sample-reading-silk-road-irrigation' },
    update: {},
    create: {
      slug: 'sample-reading-silk-road-irrigation',
      title: '[Sample] Academic Reading: Karez Underground Irrigation',
      description: 'Original sample Reading passage covering T/F/NG, Y/N/NG, MCQ, Matching Headings, Completion, and Diagram Labelling.',
      skill: SkillType.READING,
      testType: TestType.ACADEMIC,
      durationSec: 1200,
      isSample: true,
    },
  });

  await replaceSections(rd.id, [
    {
      orderIndex: 1,
      title: 'Passage 1: Engineering Beneath Arid Plains',
      imageUrl: '/samples/reading-karez-diagram.svg',
      passageText:
        '[Paragraph A] Long before mechanized pumps transformed agriculture across Central Asia, desert communities engineered gently sloping underground tunnels known as karez systems to carry snowmelt from mountain foothills to distant oasis towns. A deep mother well tapped groundwater at the top of the slope, while evenly spaced vertical access shafts allowed workers to enter the tunnel below.\n\n[Paragraph B] Because the water flows beneath the surface, evaporation losses remain minimal even during peak July heat. Historical records indicate that maintenance guilds—often organized by extended families—cleaned vertical access shafts every spring to prevent silt buildup.\n\n[Paragraph C] Although modern concrete canals deliver higher peak volumes, hydrologists argue that abandoning karez networks would be shortsighted. Gravity-fed systems require zero external electricity and avoid depleting deep fossil aquifers at the oasis outlet.',
      questions: [
        {
          orderIndex: 1,
          type: QuestionType.TRUE_FALSE_NOT_GIVEN,
          prompt: 'Karez tunnels lose large amounts of water through surface evaporation in July.',
          options: ['TRUE', 'FALSE', 'NOT GIVEN'],
          correctAnswer: 'FALSE',
          explanation: 'Paragraph B states evaporation losses remain minimal because water flows beneath the surface.',
        },
        {
          orderIndex: 2,
          type: QuestionType.TRUE_FALSE_NOT_GIVEN,
          prompt: 'Every karez guild was funded directly by royal taxes.',
          options: ['TRUE', 'FALSE', 'NOT GIVEN'],
          correctAnswer: 'NOT GIVEN',
          explanation: 'Paragraph B mentions guilds organized by extended families, with no mention of royal taxes.',
        },
        {
          orderIndex: 3,
          type: QuestionType.YES_NO_NOT_GIVEN,
          prompt: 'Does the writer believe that completely abandoning karez networks would be a wise decision?',
          options: ['YES', 'NO', 'NOT GIVEN'],
          correctAnswer: 'NO',
          explanation: 'Paragraph C notes that abandoning karez networks would be shortsighted.',
        },
        {
          orderIndex: 4,
          type: QuestionType.MCQ,
          prompt: 'Why are modern hydrologists studying karez networks again?',
          options: [
            'They use gravity without draining deep fossil aquifers',
            'They are cheaper to build than all concrete roads',
            'They require no spring maintenance at all',
            'They freeze water during winter months',
          ],
          correctAnswer: 'They use gravity without draining deep fossil aquifers',
          explanation: 'Paragraph C explains karez rely purely on gravity and avoid depleting deep fossil aquifers.',
        },
        {
          orderIndex: 5,
          type: QuestionType.MATCHING_HEADINGS,
          prompt: 'Choose the best heading for Paragraph B.',
          options: [
            'i. Seasonal upkeep and protection from heat',
            'ii. Political disputes over river borders',
            'iii. Replacing ancient wells with solar pumps',
          ],
          correctAnswer: 'i. Seasonal upkeep and protection from heat',
          explanation: 'Paragraph B focuses on minimal evaporation in July heat and spring silt maintenance.',
        },
        {
          orderIndex: 6,
          type: QuestionType.SENTENCE_COMPLETION,
          prompt: 'Complete with ONE WORD from the passage: Maintenance guilds cleared vertical shafts each spring to stop ____ buildup.',
          correctAnswer: 'silt',
          acceptedVariants: ['silt'],
          explanation: 'Paragraph B: "cleaned vertical access shafts every spring to prevent silt buildup."',
        },
        {
          orderIndex: 7,
          type: QuestionType.SUMMARY_COMPLETION,
          prompt: 'Complete the summary (ONE WORD): Gravity-fed tunnels do not require external ____ to deliver snowmelt.',
          correctAnswer: 'electricity',
          acceptedVariants: ['power'],
          explanation: 'Paragraph C: "Gravity-fed systems require zero external electricity."',
        },
        {
          orderIndex: 8,
          type: QuestionType.MAP_LABELLING,
          prompt: 'Refer to the diagram above. Which label letter marks the vertical maintenance Access Shafts?',
          options: ['A', 'B', 'C'],
          correctAnswer: 'B',
          explanation: 'In the cross-section diagram, [B] marks the vertical Access Shafts.',
        },
      ],
    },
  ]);

  // 5. Sample Listening Test covering Note Completion (variants), MCQ, Map Labelling
  const ls = await prisma.test.upsert({
    where: { slug: 'sample-listening-campus-library-orientation' },
    update: {},
    create: {
      slug: 'sample-listening-campus-library-orientation',
      title: '[Sample] Listening Practice: Innovation Library Orientation',
      description: 'Original sample Listening section with exam mode timer & accepted answer variants.',
      skill: SkillType.LISTENING,
      testType: TestType.ACADEMIC,
      durationSec: 600,
      isSample: true,
    },
  });

  await replaceSections(ls.id, [
    {
      orderIndex: 1,
      title: 'Section 1: University Library Registration',
      passageText:
        'Transcript (Sample Audio Script): "Welcome to the Tashkent Tech Hub Library. Our quiet study pods on Floor 3 open at 8:00 AM and close at 10:30 PM on weekdays. To reserve a pod, scan your student card at the kiosk near the North Entrance—please note the maximum booking is two hours per day. Printing credits cost 500 UZS per page, and you can top up online using your student ID."',
      metadata: {
        sampleAudioNotice: 'Click Play Audio (TTS) or upload custom MP3 in Admin Panel; exam mode restricts to 1 playback.',
      },
      questions: [
        {
          orderIndex: 1,
          type: QuestionType.NOTE_COMPLETION,
          prompt: 'Quiet study pods are located on Floor ____.',
          correctAnswer: '3',
          acceptedVariants: ['three', '3rd'],
          explanation: 'Speaker states pods are on Floor 3.',
        },
        {
          orderIndex: 2,
          type: QuestionType.NOTE_COMPLETION,
          prompt: 'Maximum daily pod reservation is ____ hours.',
          correctAnswer: '2',
          acceptedVariants: ['two'],
          explanation: 'Maximum booking is two hours per day (accepts 2 or two).',
        },
        {
          orderIndex: 3,
          type: QuestionType.MCQ,
          prompt: 'Where is the reservation kiosk located?',
          options: [
            'Near the North Entrance',
            'Inside the Cafeteria',
            'On the Roof Terrace',
            'At the South Gate',
          ],
          correctAnswer: 'Near the North Entrance',
          explanation: 'Speaker says the kiosk is near the North Entrance.',
        },
      ],
    },
  ]);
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
