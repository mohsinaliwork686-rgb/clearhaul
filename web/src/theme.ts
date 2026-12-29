import { createTheme } from '@mui/material/styles'

// Overpass comes from Highway Gothic, the lettering on US road signs.
const font = '"Overpass Variable", "Helvetica Neue", Arial, sans-serif'

export const theme = createTheme({
  palette: {
    primary: { main: '#12344d' },
    background: { default: '#f3f5f7' },
    text: { primary: '#1d2733', secondary: '#526070' },
    divider: '#dde3e9',
  },
  shape: { borderRadius: 8 },
  typography: {
    fontFamily: font,
    h1: { fontSize: '1.375rem', fontWeight: 800, letterSpacing: '-0.01em' },
    h2: { fontSize: '1.125rem', fontWeight: 700, lineHeight: 1.3 },
    h3: { fontSize: '1rem', fontWeight: 700 },
    button: { textTransform: 'none', fontWeight: 700 },
  },
  components: {
    MuiButton: { defaultProps: { disableElevation: true } },
    MuiToggleButton: { styleOverrides: { root: { textTransform: 'none', fontWeight: 600 } } },
  },
})
