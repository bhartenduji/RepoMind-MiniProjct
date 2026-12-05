export interface Developer {
  id: string;
  name: string;
  role: string;
  bio: string;
  photoUrl: string;
  fallbackInitials: string;
  tags: string[];
  linkedinUrl: string;
  email?: string;
}

export const REPOMIND_DEVELOPERS: Developer[] = [
  {
    id: 'anubhav-singh',
    name: 'Anubhav Singh',
    role: 'AI Integration & Backend Developer, Sandbox Verification, Deployment & APK Development',
    bio: 'Integrates AI into RepoMind’s backend and works on verifying generated tests in the sandbox.',
    photoUrl: '/developers/Anubhav%20Singh.png',
    fallbackInitials: 'AS',
    tags: ['AI Integration', 'FastAPI', 'Sandbox Verification', 'Deployment', 'APK Development'],
    linkedinUrl: 'https://www.linkedin.com/in/anubhav-sin-gh',
    email: 'anubhavsingh14122005@gmail.com',
  },
  {
    id: 'bhartendu-ji',
    name: 'Bhartendu Ji',
    role: 'Team Leader & Core Architect, AI, Deployment & APK Development',
    bio: 'Leads the team and shapes RepoMind’s core architecture and AI features.',
    photoUrl: '/developers/Bhartendu%20Ji.png',
    fallbackInitials: 'BJ',
    tags: ['Team Leadership', 'Core Architecture', 'AI', 'Deployment', 'APK Development'],
    linkedinUrl: 'https://www.linkedin.com/in/bhartendu-ji-96a2aa335',
  },
  {
    id: 'arpit-kumar-varshney',
    name: 'Arpit Kumar Varshney',
    role: 'Frontend Lead and UI-UX Designer',
    bio: 'Leads frontend development and designs the interface and interactions people use to explore RepoMind.',
    photoUrl: '/developers/Arpit%20Kumar%20Varshney.png',
    fallbackInitials: 'AV',
    tags: ['Frontend Development', 'UI Design', 'UX Design'],
    linkedinUrl: 'https://www.linkedin.com/in/arpit-kumar-varshney-8b3184326',
  },
];
