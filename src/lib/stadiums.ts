export interface StadiumInfo {
  imagePath: string;
  venueName: string;
}

export const WELCOME_STADIUM_IMAGE = "/assets/stadiums/ipl-welcome-stadium.webp";
export const SOLO_MODE_BACKGROUND = "/assets/backgrounds/solo-auction-bg.jpg";
export const MULTIPLAYER_MODE_BACKGROUND = "/assets/backgrounds/multiplayer-auction-bg.jpg";

export const FRANCHISE_STADIUMS: Record<string, StadiumInfo> = {
  CSK: {
    imagePath: "/assets/stadiums/csk-home-stadium.webp",
    venueName: "M. A. Chidambaram Stadium, Chennai",
  },
  DC: {
    imagePath: "/assets/stadiums/dc-home-stadium.webp",
    venueName: "Arun Jaitley Stadium, Delhi",
  },
  GT: {
    imagePath: "/assets/stadiums/gt-home-stadium.webp",
    venueName: "Narendra Modi Stadium, Ahmedabad",
  },
  KKR: {
    imagePath: "/assets/stadiums/kkr-home-stadium.webp",
    venueName: "Eden Gardens, Kolkata",
  },
  LSG: {
    imagePath: "/assets/stadiums/lsg-home-stadium.webp",
    venueName: "BRSABV Ekana Cricket Stadium, Lucknow",
  },
  MI: {
    imagePath: "/assets/stadiums/mi-home-stadium.webp",
    venueName: "Wankhede Stadium, Mumbai",
  },
  PBKS: {
    imagePath: "/assets/stadiums/pbks-home-stadium.webp",
    venueName: "New PCA Stadium, New Chandigarh",
  },
  RR: {
    imagePath: "/assets/stadiums/rr-home-stadium.webp",
    venueName: "Sawai Mansingh Stadium, Jaipur",
  },
  RCB: {
    imagePath: "/assets/stadiums/rcb-home-stadium.webp",
    venueName: "M. Chinnaswamy Stadium, Bengaluru",
  },
  SRH: {
    imagePath: "/assets/stadiums/srh-home-stadium.webp",
    venueName: "Rajiv Gandhi International Cricket Stadium, Hyderabad",
  },
};

export const CONFIRMED_TEAM_STORAGE_KEY = "ipl2027_confirmed_team";
