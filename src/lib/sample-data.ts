import type { EventConfig, Experience, Participant } from "./matching";

export const DEFAULT_CONFIG: EventConfig = {
  eventName: "Stockholm AI Hackathon",
  date: "2027-02-13",
  capacity: 28,
  minSize: 4,
  maxSize: 5,
  challenges: [
    { name: "Climate AI", maxTeams: 2 },
    { name: "HealthTech", maxTeams: 2 },
    { name: "Future of Work", maxTeams: 2 },
  ],
};

// [name, background, primary, secondary, experience, role, prefs, hackathons, confirmed, mates]
type Row = [string, string, string, string, Experience, string, string, number, boolean, string?];
const ROWS: Row[] = [
  ["Anna Berg", "Backend engineer at a fintech", "Python;Node", "SQL", "expert", "Developer", "Climate AI;HealthTech", 6, true, "Erik Lund"],
  ["Erik Lund", "ML engineer, recommender systems", "PyTorch;Machine Learning", "Python", "expert", "AI Engineer", "Climate AI", 4, true, "Anna Berg"],
  ["Sara Nilsson", "Product designer at Spotify", "Figma;UX research", "Prototyping", "intermediate", "Designer", "Future of Work;HealthTech", 2, true],
  ["Johan Ek", "Startup founder, B2B SaaS", "Founder;Strategy", "Sales", "expert", "Product lead", "Future of Work", 3, true],
  ["Lina Holm", "Computer science student, KTH", "JavaScript;React", "HTML", "beginner", "Developer", "HealthTech", 0, true],
  ["Omar Haddad", "Data analyst in retail", "SQL;Data visualization", "Pandas", "intermediate", "Analyst", "Climate AI", 1, true],
  ["Maja Svensson", "Product manager, healthtech", "Product roadmap;Agile", "User research", "intermediate", "Product Manager", "HealthTech", 2, true],
  ["Viktor Strand", "Full-stack developer", "TypeScript;React;Node", "Postgres", "intermediate", "Developer", "Future of Work;Climate AI", 3, true],
  ["Elin Dahl", "PhD researcher in climate modelling", "Research;Statistics", "Python", "intermediate", "Domain expert", "Climate AI", 0, true],
  ["Ahmed Yusuf", "NLP engineer", "LLM;NLP", "Python", "expert", "AI Engineer", "Future of Work;HealthTech", 5, true],
  ["Klara Lindqvist", "UX/UI designer, agency", "UI design;Figma", "Branding", "intermediate", "Designer", "Climate AI", 1, true],
  ["Nils Berglund", "Scrum master", "Agile;Project management", "Coordination", "intermediate", "Project Manager", "Future of Work", 1, true],
  ["Ida Forsberg", "Design student, Konstfack", "Figma;Prototyping", "Illustration", "beginner", "Designer", "HealthTech;Climate AI", 0, true],
  ["Lukas Wallin", "Frontend developer", "React;CSS", "Accessibility", "intermediate", "Developer", "HealthTech", 2, true],
  ["Fatima Ali", "Data scientist, telecom", "Machine Learning;Statistics", "SQL", "expert", "Data Scientist", "Climate AI;Future of Work", 3, true],
  ["Oscar Hedlund", "Growth marketer", "Marketing;Growth", "Pitch", "intermediate", "Marketing", "Future of Work", 1, true],
  ["Emma Sjöberg", "Medical doctor exploring tech", "Healthcare;Domain expert", "", "beginner", "Domain expert", "HealthTech", 0, true],
  ["Alex Petrov", "Backend engineer, Go", "Go;Kubernetes", "Backend", "expert", "Developer", "Climate AI", 7, true],
  ["Wilma Ekström", "Product owner, e-commerce", "Product owner;Strategy", "Analytics", "intermediate", "Product Manager", "Climate AI;Future of Work", 2, true],
  ["David Kim", "Computer vision engineer", "Computer vision;PyTorch", "C++", "intermediate", "AI Engineer", "HealthTech", 2, true],
  ["Hanna Björk", "Student, data science", "Python;Pandas", "SQL", "beginner", "Analyst", "Future of Work", 0, true],
  ["Mohammed Saleh", "Entrepreneur, climate startup", "Founder;Business development", "Pitch", "intermediate", "Founder", "Climate AI", 2, true],
  ["Julia Engström", "Mobile developer", "Swift;JavaScript", "Firebase", "intermediate", "Developer", "Future of Work", 1, true],
  ["Leo Andersson", "Self-taught coder", "JavaScript", "Web", "beginner", "Developer", "Climate AI", 0, false],
  ["Sofia Rossi", "Service designer", "UX;User research", "Workshops", "expert", "Designer", "Future of Work", 4, true],
  ["Karl Nyberg", "AI researcher", "Deep learning;Research", "Python", "expert", "Researcher", "HealthTech;Climate AI", 3, false],
  ["Amira Hassan", "Business student", "Marketing;Pitch", "", "beginner", "Business", "HealthTech", 0, true],
  ["Theo Lindberg", "DevOps engineer", "Backend;Cloud", "Python", "intermediate", "Developer", "Future of Work", 2, false],
  ["Nora Jansson", "Junior data analyst", "SQL;Analytics", "Excel", "beginner", "Analyst", "Climate AI", 0, false],
  ["Felix Gustafsson", "Hardware tinkerer, student", "Arduino;Python", "", "beginner", "Developer", "Climate AI", 1, false],
  ["Greta Olsson", "UX writer", "Content design;UX", "", "intermediate", "Designer", "HealthTech", 1, false],
  ["Samir Khan", "ML ops engineer", "Machine Learning;Cloud", "Docker", "intermediate", "AI Engineer", "Future of Work", 2, false],
];

export const SAMPLE_PARTICIPANTS: Participant[] = ROWS.map(([name, background, primary, secondary, experience, role, prefs, hackathons, confirmed, mates], i) => ({
  id: `s-${i + 1}`,
  name,
  email: `${name.toLowerCase().split(" ")[0]?.normalize("NFD").replace(/[^a-z]/g, "") ?? "p"}@example.com`,
  background,
  primarySkills: primary.split(";").filter(Boolean),
  secondarySkills: secondary.split(";").filter(Boolean),
  experience,
  preferredRole: role,
  projectPreferences: prefs.split(";").filter(Boolean),
  hackathons,
  learningGoals: "",
  preferredTeammates: mates ? mates.split(";") : [],
  confirmed,
  order: i + 1,
}));
