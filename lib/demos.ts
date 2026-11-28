// Scripted backup demos. They replay through the same actions the voice agent uses,
// so the board animates exactly like a live VoiceOS session.
type Step = [action: string, args?: Record<string, any>];

export const DEMOS: Record<string, { label: string; steps: Step[] }> = {
  vision: {
    label: "Vision: my 2027",
    steps: [
      ["start_board", { title: "My 2027", type: "vision", summary: "Ship the startup, get fit, see the world, and stay close to family." }],
      ["add_tile", { caption: "Launch Fabula", search: "startup presentation stage" }],
      ["add_tile", { caption: "Run a half marathon", search: "marathon runners" }],
      ["add_tile", { caption: "Backpack through Japan", search: "mount fuji cherry blossom" }],
      ["add_tile", { caption: "Sunday dinners at home", search: "family dinner table" }],
      ["add_tile", { caption: "Read 24 books", search: "reading books cozy" }],
      ["flag_gap", { text: "Which of these matters most if you only get one?" }],
    ],
  },
  story: {
    label: "Story: Romeo & Juliet",
    steps: [
      ["start_board", { title: "Romeo & Juliet in 6 frames", type: "storyboard", summary: "Two teens from feuding families fall in love; secrecy and bad timing end in tragedy." }],
      ["add_panel", { title: "The Feud", caption: "Verona's streets erupt as the Montagues and Capulets brawl again.", picture: "sword fight street", emoji: "⚔️", characters: ["Montagues", "Capulets"], mood: "tense" }],
      ["add_panel", { title: "The Party", caption: "Romeo sneaks into the Capulet ball and locks eyes with Juliet.", picture: "masquerade ball", emoji: "🎭", characters: ["Romeo", "Juliet"], mood: "happy" }],
      ["add_panel", { title: "The Balcony", caption: "They confess their love, knowing their families are enemies.", picture: "balcony night moon", emoji: "🌙", characters: ["Romeo", "Juliet"], mood: "calm" }],
      ["add_panel", { title: "Secret Wedding", caption: "Friar Laurence marries them in secret, hoping to end the feud.", picture: "wedding chapel candles", emoji: "💍", characters: ["Romeo", "Juliet", "Friar Laurence"], mood: "happy" }],
      ["add_panel", { title: "Banished", caption: "Romeo kills Tybalt in a fight and is exiled from Verona.", picture: "sword duel", emoji: "🗡️", characters: ["Romeo", "Tybalt"], mood: "dark" }],
      ["add_panel", { title: "The Tomb", caption: "A missed message leads both lovers to die in the Capulet tomb.", picture: "tomb candles roses", emoji: "🥀", characters: ["Romeo", "Juliet"], mood: "sad" }],
      ["flag_gap", { text: "Why does the Friar's letter never reach Romeo?" }],
    ],
  },
  business: {
    label: "Business: café losing customers",
    steps: [
      ["start_board", { title: "Why our café dies after 2 PM", type: "map", summary: "Afternoon revenue dropped 40% in three months." }],
      ["add_node", { label: "Afternoon sales down 40%", role: "problem", detail: "Since September" }],
      ["add_node", { label: "New Starbucks opened next door", role: "cause" }],
      ["add_node", { label: "No seating with outlets", role: "cause", detail: "Students leave after one drink" }],
      ["add_node", { label: "Menu is breakfast-only", role: "cause" }],
      ["connect", { from: "New Starbucks opened next door", to: "Afternoon sales down 40%", label: "steals walk-ins" }],
      ["connect", { from: "No seating with outlets", to: "Afternoon sales down 40%", label: "short visits" }],
      ["connect", { from: "Menu is breakfast-only", to: "Afternoon sales down 40%" }],
      ["add_node", { label: "Staff idle 2–5 PM", role: "effect" }],
      ["add_node", { label: "Cash flow tight for rent", role: "effect" }],
      ["connect", { from: "Afternoon sales down 40%", to: "Cash flow tight for rent" }],
      ["add_node", { label: "Study-hour deal with outlets", role: "fix", detail: "Target Sheridan students" }],
      ["add_node", { label: "Add an afternoon snack menu", role: "fix" }],
      ["flag_gap", { text: "You haven't said what customers actually say when they leave." }],
    ],
  },
  math: {
    label: "Math: two trains",
    steps: [
      ["start_board", { title: "When do the trains meet?", type: "steps", summary: "Two trains 300 km apart head toward each other at 70 and 80 km/h." }],
      ["add_step", { title: "Write down what we know", math: "d = 300 km,  v₁ = 70 km/h,  v₂ = 80 km/h", explanation: "They move toward each other." }],
      ["add_step", { title: "Combine the speeds", math: "v = v₁ + v₂ = 150 km/h", explanation: "Closing speed: the gap shrinks by 150 km every hour." }],
      ["add_step", { title: "Use time = distance ÷ speed", math: "t = 300 ÷ 150", explanation: "How long to close the whole gap." }],
      ["add_step", { title: "Solve", math: "t = 2 hours" }],
      ["set_answer", { answer: "They meet after 2 hours — Train A has gone 140 km, Train B 160 km." }],
      ["flag_gap", { text: "Do both trains leave at the same time? The answer assumes yes." }],
    ],
  },
  flow: {
    label: "Process: launching a hackathon",
    steps: [
      ["start_board", { title: "Launching our hackathon", type: "flow", summary: "From idea to demo day in 8 weeks." }],
      ["add_stage", { label: "Lock venue & date", owner: "President", detail: "Week 1" }],
      ["add_stage", { label: "Sponsor outreach", owner: "VP Partnerships", detail: "Weeks 1–4" }],
      ["add_stage", { label: "Open registrations", owner: "Marketing", detail: "Week 3" }],
      ["add_stage", { label: "Judges & mentors", owner: "Ops", detail: "Week 5" }],
      ["add_stage", { label: "Hack day", owner: "Everyone", detail: "Week 8" }],
      ["flag_gap", { text: "Who owns the budget sign-off before sponsor money arrives?" }],
    ],
  },
};
