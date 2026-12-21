# Changelog

All notable changes to this Graft. Versions are git tags (`v1.2.3`), newest section first.

## [Unreleased]

## [0.2.0] - 2026-12-20

- Make the repo ready to be public: MIT licence, README, CONTRIBUTING, code of conduct, PR template and CI
- Remove the compose file and the env example, AFE owns the deployment
- Require the Canva server (requires: [canva]), the server comes with the Graft once signed in, skills try a Canva tool before saying it is missing
- Card buttons send the design id as a hidden note and sit under a Quick changes label
- A version is now a git tag (`v0.2.0`): AFE installs and updates a Graft to a tag, and `afe graft publish` creates the next one.
