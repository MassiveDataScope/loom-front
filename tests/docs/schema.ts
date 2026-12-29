import type { Paths } from "../unit/http/paths";

/** A product's session routes: the library names none, so each product has its own. */
interface SessionPaths {
  "/auth/session": {
    parameters: { query?: never; header?: never; path?: never; cookie?: never };
    get: {
      parameters: { query?: never; header?: never; path?: never; cookie?: never };
      requestBody?: never;
      responses: {
        200: {
          headers: Record<string, unknown>;
          content: { "application/json": { id: string; name: string; roles: string[] } };
        };
      };
    };
  };
  "/auth/session/time": {
    parameters: { query?: never; header?: never; path?: never; cookie?: never };
    get: {
      parameters: { query?: never; header?: never; path?: never; cookie?: never };
      requestBody?: never;
      responses: {
        200: {
          headers: Record<string, unknown>;
          content: { "application/json": { idleSeconds: number; maxSeconds: number } };
        };
      };
    };
  };
  "/auth/session/extend": {
    parameters: { query?: never; header?: never; path?: never; cookie?: never };
    post: {
      parameters: { query?: never; header?: never; path?: never; cookie?: never };
      requestBody?: never;
      responses: {
        200: {
          headers: Record<string, unknown>;
          content: { "application/json": { idleSeconds: number; maxSeconds: number } };
        };
      };
    };
  };
  "/auth/password": {
    parameters: { query?: never; header?: never; path?: never; cookie?: never };
    post: {
      parameters: { query?: never; header?: never; path?: never; cookie?: never };
      requestBody: { content: { "application/json": { email: string; password: string } } };
      responses: { 204: { headers: Record<string, unknown>; content?: never } };
    };
  };
  "/auth/logout": {
    parameters: { query?: never; header?: never; path?: never; cookie?: never };
    post: {
      parameters: { query?: never; header?: never; path?: never; cookie?: never };
      requestBody?: never;
      responses: { 204: { headers: Record<string, unknown>; content?: never } };
    };
  };
}

/** A product's read of one thing by its id. */
interface BikePaths {
  "/bikes": {
    parameters: { query: { page: number }; header?: never; path?: never; cookie?: never };
    get: {
      parameters: { query: { page: number }; header?: never; path?: never; cookie?: never };
      requestBody?: never;
      responses: { 200: { headers: Record<string, unknown>; content: { "application/json": { names: string[] } } } };
    };
  };
  "/bikes/{id}": {
    parameters: { query?: never; header?: never; path: { id: string }; cookie?: never };
    get: {
      parameters: { query?: never; header?: never; path: { id: string }; cookie?: never };
      requestBody?: never;
      responses: { 200: { headers: Record<string, unknown>; content: { "application/json": { name: string } } } };
    };
  };
}

/** Stands in for the `paths` a consumer generates with openapi-typescript from its loom API's contract. */
export type paths = Paths & SessionPaths & BikePaths;
