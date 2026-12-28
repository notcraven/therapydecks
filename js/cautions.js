/* TherapyDecks cautions for sensitive decks.
   Each group lists the decks and guided decks (arc-...) it covers, the wording used when a deck has no
   contentNote of its own in catalog.json, and support lines that suit the topic.
   To mark a new deck as sensitive, add its id to a group.
   Raise "version" when the wording changes in a way people should read again: the pop-up then returns once. */
window.CAUTIONS = {
  version: 1,
  groups: [
    { topic: "Loss to suicide", ids: ["arc-loss-to-suicide"] },
    { topic: "Safety and crisis", ids: ["safety-and-stabilization", "arc-distress-and-grounding"],
      text: "These cards help someone prepare for hard moments. They can't replace a safety plan made with a clinician. If the person is thinking about suicide or self-harm now, set the cards aside, ask about it directly and get live support." },
    { topic: "Trauma", ids: ["arc-trauma-and-triggers", "trauma-and-grounding", "arc-parts-work"],
      text: "These cards can bring back painful memories, body reactions or flashbacks. Agree on a way to pause and a way to settle before you begin. Nobody has to describe what happened to them. With recent trauma, dissociation or current danger, use this deck only with a clinician trained in trauma work." },
    { topic: "Veterans and first responders", ids: ["veterans-first-responders-and-moral-injury"],
      help: `Veterans and service members in the US can call <a href="tel:988">988</a> and press 1, or text <a href="sms:838255">838255</a>.` },
    { topic: "Abuse and betrayal", ids: ["leaving-harmful-relationships", "recovering-from-narcissistic-abuse"],
      text: "These cards are for one person at a time. Never use them with the partner or family member who caused harm in the room. Leaving, or setting a limit, can raise the danger, so talk about safety first and let the person set the pace.",
      help: `In the US, the National Domestic Violence Hotline is free and confidential at <a href="tel:18007997233">1-800-799-7233</a>, and RAINN's sexual assault hotline is at <a href="tel:18006564673">1-800-656-4673</a>. If your device may be watched, use a safer one.` },
    { topic: "Affairs and betrayal", ids: ["arc-rebuilding-after-an-affair"],
      help: `If someone is hurting or controlling you, the US National Domestic Violence Hotline is free and confidential at <a href="tel:18007997233">1-800-799-7233</a>.` },
    { topic: "Eating and body image", ids: ["arc-eating-and-food-struggles", "arc-body-image", "arc-body-image-integrated-care", "arc-body-neutrality-and-the-mirror", "arc-self-compassion-and-the-mirror", "arc-mirrors-and-messages", "body-and-belonging", "food-and-nourishment", "health-and-fitness"],
      text: "Questions about food, weight or appearance can stir up distress and eating disorder urges. Choose cards with care and leave out numbers, targets and weight goals. Eating disorders can be medically dangerous, so anyone who is restricting, bingeing, purging or losing weight quickly needs care from a doctor and a trained clinician.",
      help: `In the US, the ANAD eating disorders helpline is open on weekdays at <a href="tel:18883757767">1-888-375-7767</a>.` },
    { topic: "Addiction and recovery", ids: ["recovery-and-sobriety", "arc-recovery-and-sobriety", "arc-loving-someone-with-an-addiction"],
      text: "Talking about substance use can bring on cravings or shame. Check what support is in place before you begin, and end with something steadying. Stopping suddenly after heavy use of alcohol or some medicines can be medically dangerous, so talk to a doctor first.",
      help: `In the US, SAMHSA's National Helpline is free and confidential, day and night, at <a href="tel:18006624357">1-800-662-4357</a>.` },
    { topic: "Depression and mood", ids: ["arc-depression", "low-mood-and-light", "arc-bipolar-and-mood-shifts", "arc-mania-and-the-upward-swing"],
      text: "Low or shifting moods can come with thoughts of suicide, so ask about them directly and early. Choose fewer cards on a heavy day. A sudden change in mood, sleep or energy needs a clinician's attention." },
    { topic: "Numbness and dissociation", ids: ["arc-numbness", "arc-emotional-numbness"],
      text: "Numbness often protects a person from something too big to feel. Go slowly and don't push for emotion. If someone seems far away, loses time or can't tell where they are, stop the cards and help them notice the room. Repeated episodes need a clinician's attention." },
    { topic: "Panic", ids: ["arc-panic-and-panic-attacks"],
      text: "Describing panic can set off the same sensations. Agree on a way to pause before you begin. Chest pain, fainting or trouble breathing that is new or different needs medical care right away." },
    { topic: "OCD and intrusive thoughts", ids: ["arc-ocd", "arc-ocd-and-uncertainty"],
      text: "Intrusive thoughts are unwanted and can be frightening to say aloud. Meet them calmly, and avoid repeated reassurance, which can feed the cycle. This deck does not replace exposure and response prevention with a trained clinician." },
    { topic: "Grief and loss", ids: ["arc-grief", "holding-grief", "grief-with-no-roadmap", "grief-and-ancestral-healing", "arc-missing-someone", "goodbyes-and-missing"],
      text: "Grief can surface suddenly and has no set order or timeline. Check how recent the loss is and who the person has around them. Let them choose what to share, and skip any card that assumes a kind of loss or relationship they didn't have.",
      own: { "goodbyes-and-missing": "An adult should read these cards first and choose ones that fit the child's loss and what the child has been told. Use plain, true words about death. A child can pass, draw or play an answer. If a child says they have been hurt, don't feel safe or want to die, stop, listen and get help right away." } },
    { topic: "Serious illness and dying", ids: ["serious-illness-and-end-of-life", "arc-dementia-caregiving-and-anticipatory-grief"] },
    { topic: "Pregnancy, birth and loss", ids: ["pregnancy-loss-and-infertility", "arc-perinatal-and-postpartum", "new-parents-and-postpartum"],
      text: "These cards may touch on miscarriage, stillbirth, infertility, a frightening birth or distress after having a baby. Find out what happened before you choose cards. Confusion, seeing or hearing things others don't, or thoughts of harming oneself or the baby are an emergency: get medical help right away.",
      help: `In the US, the National Maternal Mental Health Hotline takes calls and texts day and night at <a href="tel:18338526262">1-833-852-6262</a>.` },
    { topic: "Childhood and family wounds", ids: ["arc-inner-child", "inner-child-work", "arc-attachment-wounds", "arc-abandonment", "the-mother-wound", "the-father-wound", "family-estrangement", "adoption-and-foster-care", "adoption-and-foster-care-for-kids"],
      text: "These cards look back at early care, and that can bring up memories of neglect or abuse. Let the person decide how far back to go. Don't steer toward forgiveness or contact with anyone. Leave time at the end to come back to the present." }
  ]
};
