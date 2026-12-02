/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Dark green #07110D palette mapped to existing surface tokens
        navy: {
          950: '#07110D',
          900: '#0B1914',
          850: '#10241D',
          800: '#142C23',
          700: '#1B3B2F',
          600: '#285243'
        },
        brand: {
          emerald: '#10B981',
          ai: '#7C3AED',
          teal: '#14b8a6',
          cyan: '#06b6d4',
          blue: '#3b82f6',
          amber: '#f59e0b',
          rose: '#f43f5e'
        }
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      }
    },
  },
  plugins: [],
}
