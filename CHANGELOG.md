# Changelog

All notable changes to this Graft. Versions are git tags (`v1.2.3`), newest section first.

## [Unreleased]

## [0.3.1] - 2026-12-26

- A new `afe-graft-security` skill says how to write a Graft that passes AFE's safety check
- The skills helper runs the skills CLI at an exact version

## [0.3.0] - 2026-12-22

- Designs are composed with code (drawings, lettering from Google Fonts, Canva elements by id) and land in Canva as separate layers; Canva's AI generation is used only when you ask for it
- You see each draft and approve it before it is saved
- The skills follow the tools Canva's server has today (it renamed them all); a test compares the two
- An expired connection is told apart: reload the chat first, sign in again only if it still fails

## [0.2.0] - 2026-12-20

- Make the repo ready to be public: MIT licence, README, CONTRIBUTING, code of conduct, PR template and CI
- Remove the compose file and the env example, AFE owns the deployment
- Require the Canva server (requires: [canva]), the server comes with the Graft once signed in, skills try a Canva tool before saying it is missing
- Card buttons send the design id as a hidden note and sit under a Quick changes label
- A version is now a git tag (`v0.2.0`): AFE installs and updates a Graft to a tag, and `afe graft publish` creates the next one.
