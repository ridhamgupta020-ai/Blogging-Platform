"use strict";

module.exports = [
  {
    ignores: ["dist/**", "node_modules/**", "Backend/data/**", "Backend/uploads/**"]
  },
  {
    files: ["**/*.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "commonjs",
      globals: {
        Buffer: "readonly",
        URL: "readonly",
        URLSearchParams: "readonly",
        console: "readonly",
        fetch: "readonly",
        Headers: "readonly",
        FormData: "readonly",
        Blob: "readonly",
        process: "readonly",
        setTimeout: "readonly",
        clearTimeout: "readonly",
        setInterval: "readonly",
        clearInterval: "readonly",
        module: "readonly",
        require: "readonly",
        __dirname: "readonly",
        __filename: "readonly"
      }
    },
    rules: {
      "no-unused-vars": ["warn", { argsIgnorePattern: "^_" }],
      "no-undef": "error"
    }
  },
  {
    files: ["Frontend/js/**/*.js"],
    languageOptions: {
      sourceType: "script",
      globals: {
        alert: "readonly",
        atob: "readonly",
        btoa: "readonly",
        cancelAnimationFrame: "readonly",
        clearInterval: "readonly",
        clearTimeout: "readonly",
        confirm: "readonly",
        document: "readonly",
        DOMParser: "readonly",
        Element: "readonly",
        Event: "readonly",
        fetch: "readonly",
        File: "readonly",
        FormData: "readonly",
        Headers: "readonly",
        history: "readonly",
        Image: "readonly",
        IntersectionObserver: "readonly",
        KeyboardEvent: "readonly",
        location: "readonly",
        localStorage: "readonly",
        matchMedia: "readonly",
        MouseEvent: "readonly",
        MutationObserver: "readonly",
        navigator: "readonly",
        performance: "readonly",
        prompt: "readonly",
        requestAnimationFrame: "readonly",
        screen: "readonly",
        sessionStorage: "readonly",
        setInterval: "readonly",
        setTimeout: "readonly",
        TextDecoder: "readonly",
        TextEncoder: "readonly",
        URL: "readonly",
        URLSearchParams: "readonly",
        window: "readonly"
      }
    }
  }
];
