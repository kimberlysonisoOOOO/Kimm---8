import {
  initializeApp
} from "https://www.gstatic.com/firebasejs/12.7.0/firebase-app.js";

import {
  getDatabase,
  ref,
  onValue,
  set
} from "https://www.gstatic.com/firebasejs/12.7.0/firebase-database.js";

import {
  getAuth,
  signInAnonymously,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/12.7.0/firebase-auth.js";

// =====================================================
// FIREBASE CONFIGURATION
// =====================================================

const firebaseConfig = {
  apiKey: "AIzaSyCxIAtN-u44ftpWa_K4U6eKr-aUnRdfy6E",
  authDomain: "kimberly-dd5cb.firebaseapp.com",
  databaseURL: "https://kimberly-dd5cb-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "kimberly-dd5cb",
  storageBucket: "kimberly-dd5cb.firebasestorage.app",
  messagingSenderId: "564438981800",
  appId: "1:564438981800:web:da3a85cb4b1f405173b69d"
};

const app = initializeApp(firebaseConfig);
const database = getDatabase(app);
const auth = getAuth(app);

const sensorRef = ref(database, "ESP32_Data");
const led1ControlRef = ref(database, "LED_Control/LED1");
const led2ControlRef = ref(database, "LED_Control/LED2");
const led1StatusRef = ref(database, "LED_Status/LED1");
const led2StatusRef = ref(database, "LED_Status/LED2");
const motionRef = ref(database, "Motion_Status/detected");
const emailSettingsRef = ref(database, "emailSettings");

let allReadings = [];
let sensorChart = null;

let manualLedStates = { 1: false, 2: false };
let actualLedStates = { 1: false, 2: false };

let motionDetected = false;
let authReady = false;
let monitoringInitialized = false;
let settingsLoaded = false;

const $ = (id) => document.getElementById(id);

const temperatureElement = $("temperature");
const humidityElement = $("humidity");
const connectionStatus = $("connectionStatus");
const historyTable = $("historyTable");
const graphDate = $("graphDate");
const historyDate = $("historyDate");

onAuthStateChanged(auth, (user) => {
  if (user) {
    authReady = true;
    connectionStatus.textContent = "Connected to Firebase";
    connectionStatus.style.color = "#15803d";
    initializeMonitoring();
  } else {
    authReady = false;
    signInAnonymously(auth).catch((error) => {
      console.error("[Firebase Auth Error]", error);
      connectionStatus.textContent = "Firebase authentication failed";
      connectionStatus.style.color = "#dc2626";
    });
  }
});

function initializeMonitoring() {
  if (monitoringInitialized) return;
  monitoringInitialized = true;

  onValue(sensorRef, (snapshot) => {
    allReadings = flattenReadings(snapshot.val());
    connectionStatus.textContent = "Connected to Firebase";
    connectionStatus.style.color = "#15803d";

    if (allReadings.length) {
      const latest = allReadings[allReadings.length - 1];
      temperatureElement.textContent = latest.temperature.toFixed(1);
      humidityElement.textContent = latest.humidity.toFixed(1);

      if (!graphDate.value) graphDate.value = latest.date;
      if (!historyDate.value) historyDate.value = latest.date;

      renderGraph();
      renderHistory();
    } else {
      temperatureElement.textContent = "--";
      humidityElement.textContent = "--";
      historyTable.innerHTML =
        '<tr><td colspan="3">No sensor records found.</td></tr>';
    }
  }, (error) => {
    console.error("[Sensor Firebase Error]", error);
    connectionStatus.textContent = "Firebase connection error";
    connectionStatus.style.color = "#dc2626";
  });

  onValue(led1ControlRef, (s) => {
    manualLedStates[1] = s.val() === true;
    updateLedDisplay(1);
  });

  onValue(led2ControlRef, (s) => {
    manualLedStates[2] = s.val() === true;
    updateLedDisplay(2);
  });

  onValue(led1StatusRef, (s) => {
    actualLedStates[1] = s.val() === true;
    updateLedDisplay(1);
  });

  onValue(led2StatusRef, (s) => {
    actualLedStates[2] = s.val() === true;
    updateLedDisplay(2);
  });

  onValue(motionRef, (s) => {
    motionDetected = s.val() === true;
    const el = $("motionStatus");
    if (!el) return;

    el.textContent = motionDetected ? "MOTION DETECTED" : "NO MOTION";
    el.className = "motion-status " +
      (motionDetected ? "motion-active" : "motion-inactive");
  });

  onValue(emailSettingsRef, (snapshot) => {
    const s = snapshot.val() || {};
    settingsLoaded = true;

    $("emailEnabled").checked = s.emailEnabled === true;
    $("motionAlertEnabled").checked = s.motionAlertEnabled !== false;
    $("recipientEmail").value = s.recipientEmail || "";

    $("temperatureLow").value = s.temperatureLow ?? 20;
    $("temperatureHigh").value = s.temperatureHigh ?? 35;
    $("humidityLow").value = s.humidityLow ?? 30;
    $("humidityHigh").value = s.humidityHigh ?? 80;

    $("emailSettingsStatus").textContent =
      "Settings loaded from Firebase.";
  }, (error) => {
    console.error("[Email Settings Error]", error);
    $("emailSettingsStatus").textContent =
      "Unable to load email settings from Firebase.";
  });
}

function flattenReadings(data) {
  const readings = [];
  if (!data) return readings;

  Object.entries(data).forEach(([date, times]) => {
    if (!times || typeof times !== "object") return;

    Object.entries(times).forEach(([time, value]) => {
      if (
        value &&
        typeof value.temperature === "number" &&
        typeof value.humidity === "number"
      ) {
        readings.push({
          date,
          time,
          temperature: value.temperature,
          humidity: value.humidity
        });
      }
    });
  });

  readings.sort((a, b) =>
    (a.date + " " + a.time).localeCompare(b.date + " " + b.time)
  );

  return readings;
}

function renderGraph() {
  if (!graphDate || !$("sensorChart")) return;

  const records = allReadings.filter(item => item.date === graphDate.value);
  const ctx = $("sensorChart").getContext("2d");

  if (sensorChart) sensorChart.destroy();

  sensorChart = new Chart(ctx, {
    type: "line",
    data: {
      labels: records.map(item => item.time),
      datasets: [
        {
          label: "Temperature (°C)",
          data: records.map(item => item.temperature),
          borderColor: "#e11d48",
          backgroundColor: "rgba(225,29,72,0.1)",
          tension: 0.3
        },
        {
          label: "Humidity (%)",
          data: records.map(item => item.humidity),
          borderColor: "#9333ea",
          backgroundColor: "rgba(147,51,234,0.1)",
          tension: 0.3
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      interaction: { intersect: false, mode: "index" },
      scales: { y: { beginAtZero: true } }
    }
  });
}

function renderHistory() {
  const records = allReadings.filter(item => item.date === historyDate.value);

  if (!records.length) {
    historyTable.innerHTML =
      '<tr><td colspan="3">No records for this date.</td></tr>';
    return;
  }

  historyTable.innerHTML = records.slice().reverse().map(item => `
    <tr>
      <td>${item.time}</td>
      <td>${item.temperature.toFixed(1)}</td>
      <td>${item.humidity.toFixed(1)}</td>
    </tr>
  `).join("");
}

graphDate.addEventListener("change", renderGraph);
historyDate.addEventListener("change", renderHistory);

function updateLedDisplay(n) {
  const actual = actualLedStates[n];
  const manual = manualLedStates[n];

  const status = $(n === 1 ? "led1Status" : "led2Status");
  const manualStatus = $(n === 1 ? "led1Manual" : "led2Manual");
  const button = $(n === 1 ? "led1Button" : "led2Button");

  if (!status || !manualStatus || !button) return;

  status.textContent = actual ? "ON" : "OFF";
  status.className = "led-status " + (actual ? "on" : "off");
  manualStatus.textContent =
    manual ? "Manual Setting: ON" : "Manual Setting: OFF";
  button.textContent = manual ? "Turn Manual OFF" : "Turn Manual ON";
}

async function toggleLed(ledNumber) {
  const message = $("ledMessage");

  if (!authReady) {
    message.textContent = "Connecting to Firebase. Please wait.";
    return;
  }

  if (ledNumber !== 1 && ledNumber !== 2) return;

  const button = $(ledNumber === 1 ? "led1Button" : "led2Button");
  button.disabled = true;

  try {
    const nextState = !manualLedStates[ledNumber];
    await set(ref(database, `LED_Control/LED${ledNumber}`), nextState);
    message.textContent =
      `LED ${ledNumber} manual setting: ${nextState ? "ON" : "OFF"}.`;
  } catch (error) {
    console.error("[LED CONTROL ERROR]", error);
    message.textContent =
      "Unable to send LED command. Check Firebase connection.";
  } finally {
    button.disabled = false;
  }
}

async function saveEmailSettings() {
  const status = $("emailSettingsStatus");
  const saveButton = $("saveEmailSettings");

  if (!authReady || !settingsLoaded) {
    status.textContent = "Please wait for Firebase settings to load.";
    return;
  }

  const recipientEmail = $("recipientEmail").value.trim();
  const temperatureLow = Number($("temperatureLow").value);
  const temperatureHigh = Number($("temperatureHigh").value);
  const humidityLow = Number($("humidityLow").value);
  const humidityHigh = Number($("humidityHigh").value);

  if (
    !Number.isFinite(temperatureLow) ||
    !Number.isFinite(temperatureHigh) ||
    !Number.isFinite(humidityLow) ||
    !Number.isFinite(humidityHigh)
  ) {
    status.textContent = "Please enter valid threshold numbers.";
    return;
  }

  if (temperatureLow >= temperatureHigh) {
    status.textContent =
      "Temperature Low must be lower than Temperature High.";
    return;
  }

  if (
    humidityLow < 0 || humidityHigh > 100 ||
    humidityLow >= humidityHigh
  ) {
    status.textContent =
      "Humidity thresholds must be 0–100, and Low must be lower than High.";
    return;
  }

  if (
    $("emailEnabled").checked &&
    (!recipientEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail))
  ) {
    status.textContent =
      "Enter a valid recipient email before enabling email alerts.";
    return;
  }

  const settings = {
    emailEnabled: $("emailEnabled").checked,
    motionAlertEnabled: $("motionAlertEnabled").checked,
    recipientEmail,
    temperatureLow,
    temperatureHigh,
    humidityLow,
    humidityHigh
  };

  saveButton.disabled = true;
  status.textContent = "Saving settings...";

  try {
    await set(emailSettingsRef, settings);
    status.textContent = "Email settings saved successfully to Firebase.";
  } catch (error) {
    console.error("[SAVE EMAIL SETTINGS ERROR]", error);
    status.textContent = "Unable to save settings. Check Firebase rules.";
  } finally {
    saveButton.disabled = false;
  }
}

window.toggleLed = toggleLed;
window.saveEmailSettings = saveEmailSettings;

console.log("[SYSTEM] Kimberly Activity 8 Monitoring System Loaded.");
