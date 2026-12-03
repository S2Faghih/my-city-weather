# My City Weather

Search for a city in Persian or English to see its current weather and a seven-day forecast, covering today and the next six days.

The project is built with HTML, CSS, and JavaScript, without a framework. All requests are sent directly from the browser to [Open-Meteo](https://open-meteo.com/).

## Searching for a City

Enter a city name and press Enter or click the search button. If several matching locations are found, use the province and country to choose the right one. If there is only one result, its weather report is displayed automatically.

The main card shows the current temperature, feels-like temperature, humidity, wind speed, and weather conditions. Its colors and background illustration change depending on whether it is daytime or nighttime in the selected city. The daily cards below show the highest and lowest temperatures and the probability of precipitation.

To check another city, use the same search field at the top of the page. The results update without reloading the page.

## Fetching and Storing Data

I used the [Geocoding API](https://open-meteo.com/en/docs/geocoding-api) to find city coordinates and the [Weather Forecast API](https://open-meteo.com/en/docs) to retrieve current conditions and daily forecasts.

Forecast responses are stored in `localStorage` along with the time they were fetched. Each cache key is based on latitude and longitude, so different spellings of a city name can share the same cached report. For example, searching for Tabriz in Persian and then in English retrieves the same cached forecast when the same location is selected.

- If a report was fetched less than 30 minutes ago, the app displays the cached data and indicates how many minutes have passed since it was fetched.
- Once the report is 30 minutes old, the app requests fresh weather data. If that request fails and an older report for the same city is available, the app displays it with a label indicating that the data is outdated.
- The five most recently viewed cities appear below the search field. Selecting one uses its saved coordinates and skips the city-name lookup.

Temperatures are converted between Celsius and Fahrenheit in the browser without sending another request. The selected unit is saved for the next visit.

## Running Locally

Keep the three main files in the same folder. With Python 3 installed, open a terminal in the folder containing `index.html` and run the appropriate command.

On Windows

```powershell
py -m http.server 8000 --bind 127.0.0.1
```

On Linux or macOS

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

Then open the [local site](http://127.0.0.1:8000/) in your browser. Press `Ctrl+C` in the terminal to stop the local server.

An internet connection is required to search for cities and fetch fresh weather data. No library installation or API key is needed.

## Project Structure

| File | Description |
| --- | --- |
| `index.html` | Page structure, search form, weather icons, and forecast card template |
| `style.css` | Day and night styles, colors, and responsive layouts |
| `script.js` | City search, weather requests and rendering, temperature conversion, caching, and recent cities |

The interface is in Persian and uses a right-to-left layout. On wide screens, the seven forecast cards appear in a single row. Below 600 pixels, they are stacked vertically. The site uses the [Vazirmatn](https://fonts.google.com/specimen/Vazirmatn) font.

## Author

Sajedeh Sadat Faghih  
Student ID: 40231041
