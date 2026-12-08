// Wikipedia topics for the daily field notes. Each one draws random articles
// from a few hand-picked English Wikipedia categories: broad ones (like all
// of "Christianity") pull in too much trivia, small ones keep it interesting.

export type FactTopic = { id: string; label: string; icon: string; categories: string[] };

/** Not a category: random articles from your own Wikipedia watchlist (needs WIKIPEDIA_TOKEN). */
export const WATCHLIST_TOPIC = "watchlist";

export const FACT_TOPICS: FactTopic[] = [
  {
    id: "philosophy",
    label: "Philosophy",
    icon: "🦉",
    categories: ["Thought experiments", "Philosophical paradoxes", "Philosophical theories", "Concepts in ethics", "Philosophical arguments"],
  },
  { id: "arts", label: "Arts", icon: "🎨", categories: ["Art movements", "Painting techniques", "Artistic techniques", "Art history"] },
  {
    id: "christianity",
    label: "Christianity",
    icon: "✝️",
    categories: ["Church Fathers", "Christian mysticism", "Christian iconography", "Christian symbols", "Christian theology"],
  },
  {
    id: "religion",
    label: "Religion",
    icon: "🕯️",
    categories: ["Religious practices", "Religious symbols", "Comparative religion", "Mysticism", "Monasticism", "Mythological objects"],
  },
  { id: "ai", label: "AI", icon: "🤖", categories: ["History of artificial intelligence", "Artificial intelligence", "Machine learning"] },
  {
    id: "technology",
    label: "Technology",
    icon: "⚙️",
    categories: ["History of technology", "Inventions", "History of computing", "History of computing hardware", "Robotics", "Cryptography"],
  },
  {
    id: "exploration",
    label: "Exploration",
    icon: "🧭",
    categories: ["Age of Discovery", "Maritime history of Portugal", "History of navigation", "Navigation", "Ancient astronomy"],
  },
  { id: "mind", label: "Mind", icon: "🧠", categories: ["Cognitive biases", "Optical illusions"] },
  { id: "nature", label: "Nature", icon: "🌿", categories: ["Ethology", "Botany", "Animal intelligence"] },
  {
    id: "science",
    label: "Science and space",
    icon: "🔭",
    categories: ["Physical phenomena", "Unsolved problems in physics", "Space technology", "Space exploration"],
  },
  { id: WATCHLIST_TOPIC, label: "Your watchlist", icon: "📌", categories: [] },
];
