export interface CharacterAction {
  id: string;
  action: 'enter' | 'stay' | 'exit';
}

export interface StoryNode {
  issue: number;
  location: string;
  text: string;
  characters?: CharacterAction[];
  storyDate?: string;
  offset?: number;
  color?: string;
  url?: string;
}

export interface Note {
  text: string;
  issue?: number;
  realDate?: string;
  storyDate?: string;
  endIssue?: number;
  endRealDate?: string;
  endStoryDate?: string;
}

export interface Character {
  id: string;
  name: string;
  color?: string;
  group?: string;
  description?: string;
  imageUrl?: string;
}

export interface Location {
  id: string;
  name: string;
  description?: string;
  group?: string;
  size?: number;
  color?: string;
}

export interface Chapter {
  number: number;
  name?: string;
  realDate?: string;
}

export interface Issue {
  number: number;
  chapter: number;
  realDate: string;
  name?: string;
}

export interface Timeline {
  name: string;
  description?: string;
  url?: string;
}

export interface LocationGroup {
  id: string;
  name: string;
  description?: string;
  order?: number;
}

export interface CharacterGroup {
  id: string;
  name: string;
  description?: string;
}

export interface TimelineFile {
  timeline: Timeline;
  characters: Character[];
  locations: Location[];
  chapters: Chapter[];
  issues: Issue[];
  nodes: StoryNode[];
  notes?: Note[];
  location_groups?: LocationGroup[];
  character_groups?: CharacterGroup[];
}

export interface TimelineRef {
  id: string;
  name: string;
  owner: 'builtin' | 'user';
}

export interface User {
  email: string;
  name: string;
}
