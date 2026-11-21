# Project

## Overview

A multi-client bill generation and management platform for small and medium-sized businesses.

## Users

- Admin: creates and manages Client accounts and platform access.
- Client: represents one company and manages its profile, buyers, bills, bill history, and downloads.

## Product Requirements

- Exactly two roles: Admin and Client; no public registration.
- Isolate each Client's data on the server.
- Support company onboarding, multiple contacts, addresses, GST registrations, and bill preferences.
- Support saved buyers, a fixed bill form based on the provided blank reference, decimal-safe calculations, PDF download, and print.
- Preserve immutable bill versions and meaningful audit records.
- Do not claim legal GST compliance or add government integrations.
- Use a responsive interface and verify it at the documented viewport sizes.

## Technology Stack

- MongoDB with Mongoose.
- Node.js and Express.
- React with Vite.
- TypeScript for application code.
- Authentication uses short-lived access JWTs, rotating refresh sessions in secure HttpOnly cookies, and bcrypt password hashes.

The repository initially contained only a framework-independent agent-development boilerplate. The MERN application has since been introduced alongside that tooling; keep future changes incremental and avoid replacing the shared agent infrastructure.

## Initial Scope

Start with the application foundation and the prompt's first implementation phase: authentication and Admin account management. Add later modules in the order recorded in `.ai/TASKS.md`.

## Out of Scope

- Public signup.
- Subscriptions, software payments, or billing platform transaction features.
- Government integrations or claims of legal GST compliance.
