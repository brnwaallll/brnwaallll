#!/usr/bin/env node
// Fetches public GitHub profile data for the cards and writes profile/data/github.json.
// Without GITHUB_TOKEN it prints a message and exits successfully (render.mjs then shows an awaiting placeholder).

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

const token = process.env.GITHUB_TOKEN;
if (!token) {
  console.log('GITHUB_TOKEN is not set - skipping the GitHub fetch. Numeric cards will show "Awaiting GitHub token / sync".');
  process.exit(0);
}

const config = JSON.parse(await fs.readFile(path.join(here, 'config.json'), 'utf8'));
const login = config.username;

const to = new Date();
const from = new Date(to.getTime() - 364 * 24 * 60 * 60 * 1000);

const query = `
query ProfileCards($login: String!, $from: DateTime!, $to: DateTime!) {
  user(login: $login) {
    login
    createdAt
    followers {
      totalCount
    }
    contributionsCollection(from: $from, to: $to) {
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
          }
        }
      }
      totalCommitContributions
      totalPullRequestContributions
      totalIssueContributions
    }
    pullRequests {
      totalCount
    }
    issues {
      totalCount
    }
    repositories(
      first: 100
      ownerAffiliations: OWNER
      privacy: PUBLIC
      isFork: false
      orderBy: { field: STARGAZERS, direction: DESC }
    ) {
      totalCount
      nodes {
        name
        nameWithOwner
        description
        url
        homepageUrl
        stargazerCount
        forkCount
        pushedAt
        createdAt
        primaryLanguage {
          name
        }
        languages(first: 20, orderBy: { field: SIZE, direction: DESC }) {
          edges {
            size
            node {
              name
            }
          }
        }
        repositoryTopics(first: 20) {
          nodes {
            topic {
              name
            }
          }
        }
      }
    }
  }
}`;

let response;
try {
  response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': `${login}-profile-cards`,
    },
    body: JSON.stringify({ query, variables: { login, from: from.toISOString(), to: to.toISOString() } }),
  });
} catch (error) {
  console.error(`Could not reach the GitHub GraphQL API: ${error.message}`);
  process.exit(1);
}

if (!response.ok) {
  const body = (await response.text()).slice(0, 500);
  console.error(`GitHub API request failed with ${response.status} ${response.statusText}: ${body}`);
  process.exit(1);
}

const payload = await response.json();
if (payload.errors?.length) {
  console.error(`GitHub GraphQL errors: ${payload.errors.map((error) => error.message).join('; ')}`);
  process.exit(1);
}

const user = payload.data?.user;
if (!user) {
  console.error(`GitHub user "${login}" was not found.`);
  process.exit(1);
}

const calendar = user.contributionsCollection.contributionCalendar;
const days = calendar.weeks
  .flatMap((week) => week.contributionDays)
  .map((day) => ({ date: day.date, count: day.contributionCount }))
  .sort((a, b) => a.date.localeCompare(b.date));

const repoNodes = user.repositories.nodes ?? [];
const repos = repoNodes
  .map((repo) => ({
    name: repo.name,
    nameWithOwner: repo.nameWithOwner,
    description: repo.description ?? '',
    url: repo.url,
    homepageUrl: repo.homepageUrl ?? '',
    stars: repo.stargazerCount ?? 0,
    forks: repo.forkCount ?? 0,
    language: repo.primaryLanguage?.name ?? '',
    topics: (repo.repositoryTopics?.nodes ?? []).map((node) => node.topic.name).filter(Boolean),
    pushedAt: repo.pushedAt ?? '',
    createdAt: repo.createdAt ?? '',
  }))
  .sort((a, b) => b.stars - a.stars || (b.pushedAt || '').localeCompare(a.pushedAt || ''));

const languageSizes = new Map();
for (const repo of repoNodes) {
  for (const edge of repo.languages?.edges ?? []) {
    const name = edge.node?.name;
    if (!name || !edge.size) continue;
    languageSizes.set(name, (languageSizes.get(name) ?? 0) + edge.size);
  }
  if (repo.primaryLanguage?.name && !languageSizes.has(repo.primaryLanguage.name)) {
    languageSizes.set(repo.primaryLanguage.name, 1);
  }
}
const languages = [...languageSizes.entries()]
  .map(([name, size]) => ({ name, size }))
  .sort((a, b) => b.size - a.size);

const stars = repoNodes.reduce((sum, repo) => sum + (repo.stargazerCount ?? 0), 0);
const stats = {
  commits: user.contributionsCollection.totalCommitContributions ?? 0,
  prs: user.pullRequests?.totalCount ?? 0,
  issues: user.issues?.totalCount ?? 0,
  stars,
  repos: user.repositories?.totalCount ?? repoNodes.length,
};

const data = {
  source: 'github',
  fetchedAt: new Date().toISOString(),
  login: user.login,
  profile: {
    followers: user.followers?.totalCount ?? 0,
    createdAt: user.createdAt ?? '',
  },
  contributions: {
    from: from.toISOString(),
    to: to.toISOString(),
    total: days.reduce((sum, day) => sum + day.count, 0),
    days,
  },
  stats,
  repos,
  languages,
};

const outDir = path.join(here, 'data');
await fs.mkdir(outDir, { recursive: true });
await fs.writeFile(path.join(outDir, 'github.json'), `${JSON.stringify(data, null, 2)}\n`, 'utf8');

console.log(
  `Saved GitHub data for ${user.login}: ${days.length} days, ${stats.commits} commits, ${stats.prs} PRs, ${stats.repos} repos, ${languages.length} languages.`
);
