# 🍸 Mysterik Net • Mendoza Hotspots & Fiestas

Plataforma digital exclusiva y progresiva (PWA) de alto rendimiento para explorar, geolocalizar y reservar en las **4 experiencias y fiestas más icónicas de Mendoza, Argentina**:

---

## 🌟 Los 4 Hotspots Oficiales de Mendoza

1. **🍷 Martino Wines**
   - **Ubicación:** Curupaytí 2400, Mayor Drummond, Luján de Cuyo (Est. 1924).
   - **Propuesta:** Bodega boutique de autor, menú maridaje de pasos de alta cocina regional, cata de cepas inusuales de colección (Marselan, Sangiovese, Pedro Ximénez) y sunsets mágicos en el parque entre viñedos centenarios.
   - **Identidad:** Logotipo oficial [`martino-logo.png`](martino-logo.png) integrado y galería fotográfica.

2. **🎸 La New Rock**
   - **Identidad:** *"La fiesta más icónica de Mendoza"*.
   - **Propuesta:** Evento masivo legendario. Clásicos del rock nacional argentino, pop, hits inoxidables de todas las épocas, despliegue escénico y sectores VIP.
   - **Reservas:** Mesas exclusivas y accesos directos coordinados por WhatsApp.

3. **🍸 La Upstairs**
   - **Identidad:** *"La fiesta más top de Mendoza"*.
   - **Ubicación:** Rooftop Bar en el Piso 17 del Hotel Sheraton Mendoza (Primitivo de la Reta 989, Ciudad).
   - **Propuesta:** Vista panorámica nocturna de 360° a toda la ciudad iluminada y la Cordillera de los Andes, coctelería de autor premium, sushi Nikkei y line-ups de DJs exclusivos.

4. **🍻 Frankie en La Reserva Bar**
   - **Ubicación:** Complejo La Reserva Bar, calle Rivadavia (justo frente al Hotel Sheraton).
   - **Propuesta:** El punto neurálgico para after office, la mejor previa y noches distendidas entre amigos: patio cervecero al aire libre, cervezas tiradas, gin tonics tirados, tapas, picadas calientes y burgers caseras.

---

## 🚀 Arquitectura & Funcionalidades Destacadas

### 📲 1. Acceso Directo & App Shortcuts (PWA Progresiva)
- **Botón "Crear un acceso directo a la red"**:
  - Animación de **radar pulsante continuo** (`goldenRadar`).
  - Dispara la API nativa `beforeinstallprompt` o despliega un **modal interactivo** para Android (Chrome) e iOS (Safari).
- **Atajos de Aplicación (`shortcuts` en `manifest.json`)**:
  - Al mantener presionado el icono de la app en la pantalla del celular, permite ingresar directamente a cualquiera de los 4 hotspots (*Martino Wines*, *La New Rock*, *La Upstairs*, *Frankie en La Reserva*).

### 🗺️ 2. Motor de Mapas 100% Libre y Sin Costo (OpenStreetMap + Leaflet)
- **Cero Dependencias de Pago & Cero Claves de API**:
  - Funciona con servidores comunitarios de OpenStreetMap Humanitarian (`tile.openstreetmap.fr/hot`), sin cuotas ni marcas de agua de facturación.
- **Conmutador Modo Noche VIP / Día**:
  - Filtro acelerado por GPU (`.osm-dark-tiles .leaflet-tile-pane`) con tonos oscuros y dorados a juego con la identidad de marca, conmutable con un solo toque (🌙 Noche VIP / ☀️ Modo Día) y persistencia en `localStorage`.
- **Controles Táctiles Flotantes**:
  - Botones dedicados de Zoom In (+), Zoom Out (-) y recentrado rápido con micro-interacciones.
- **Navegación GPS Directa**:
  - Integración en un toque con **Google Maps** y **Waze** (`waze://`).

### 🔗 3. Deep Linking & Web Share API Nativa
- **Deep Linking por Hash URL**:
  - Acceso directo mediante URL hash: `#martino-wines`, `#fiesta-new-rock`, `#la-upstairs`, `#frankie-reserva`. Centra el mapa y abre automáticamente la ficha de experiencia.
- **Botón de Compartir Integrado**:
  - Utiliza la Web Share API nativa del sistema operativo para compartir vía WhatsApp, Instagram Stories o Telegram, con respaldo automático de copiado de link al portapapeles y notificación Toast.

### 📍 4. Calculadora de Distancia GPS (Mendoza)
- Función opcional **"Mi Distancia"** que calcula en tiempo real los kilómetros exactos desde la ubicación del usuario hasta cada uno de los 4 hotspots utilizando la fórmula matemática de Haversine.

### 📋 5. Motor de Reservas Directas por WhatsApp
- Centralizado hacia la línea oficial: **`+54 9 261 709-4195`**.
- Formulario modal personalizado para cada lugar:
  - Nombre y Apellido.
  - Selector ágil de comensales (con botones `+` y `-`).
  - Momento de reserva (Hoy por la noche, Mañana, Fin de semana, Almuerzo/Tarde o fecha específica).
  - Selección de plan oficial del local.
  - Notas especiales (cumpleaños, vista, celiaquía).
- **Previsualización en tiempo real** del mensaje estructurado antes del envío.
- **Botón de Copiar Mensaje**: Permite copiar el texto listo para enviar por cualquier vía de mensajería alternativa.

### 🌐 6. Sistema Multilingüe Completo (I18N)
- Conmutador en cabecera para **Español (ES)**, **Inglés (EN)** y **Portugués (PT)** con traducción 100% integral.

### 🔞 7. Puerta de Verificación de Mayoría de Edad (+18 Gate)
- Control de ingreso con confirmación de mayoría de edad para cumplir con normativas sobre bebidas alcohólicas y locales nocturnos, con persistencia en `localStorage`.

### ⚡ 8. Service Worker v8 (Offline & Resiliencia)
- Caché `mysterik-cache-v8` y `mysterik-tiles-v1` con estrategia *stale-while-revalidate* para funcionamiento ultra-rápido y soporte sin conexión a internet.

---

## 📂 Estructura del Repositorio

```text
MiSuperTienda/
├── index.html          # Aplicación principal SPA (Tailwind CSS, FontAwesome, Leaflet, OSM)
├── manifest.json       # Manifiesto PWA con app shortcuts para Android / iOS
├── sw.js               # Service Worker v8 con precache y mapa offline
├── logomysterik.png    # Isologotipo oficial de Mysterik Net
├── martino-logo.png    # Logotipo oficial de Bodega Martino Wines
└── README.md           # Documentación arquitectónica completa
```

---

## 💻 Ejecución Local

Para probar la plataforma en tu entorno local:

```bash
# Iniciar un servidor HTTP local (puerto 8080)
python -m http.server 8080

# Abrir en el navegador
http://localhost:8080
```

---

## 🔒 Licencia & Términos
Plataforma desarrollada para **Mysterik Net**. Los mapas y mosaicos geográficos se proveen bajo licencia abierta **© OpenStreetMap contributors**.
