/**
 * GeoDraw - Geometry Core Classes
 * Định nghĩa các đối tượng hình học cơ bản
 */

// =========================================
// Utility Functions
// =========================================
const Utils = {
    // Generate unique ID
    uid: () => 'obj_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9),
    
    // Distance between two points
    dist: (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1),
    
    // Angle between three points (in radians)
    angle: (ax, ay, bx, by, cx, cy) => {
        const v1x = ax - bx, v1y = ay - by;
        const v2x = cx - bx, v2y = cy - by;
        const dot = v1x * v2x + v1y * v2y;
        const mag1 = Math.hypot(v1x, v1y);
        const mag2 = Math.hypot(v2x, v2y);
        return Math.acos(Math.max(-1, Math.min(1, dot / (mag1 * mag2))));
    },
    
    // Snap value to grid
    snap: (val, gridSize) => Math.round(val / gridSize) * gridSize,
    
    // Clamp value
    clamp: (val, min, max) => Math.max(min, Math.min(max, val)),
    
    // Linear interpolation
    lerp: (a, b, t) => a + (b - a) * t,
    
    // Check if point is near line segment
    pointLineDist: (px, py, x1, y1, x2, y2) => {
        const A = px - x1, B = py - y1;
        const C = x2 - x1, D = y2 - y1;
        const dot = A * C + B * D;
        const lenSq = C * C + D * D;
        let param = -1;
        if (lenSq !== 0) param = dot / lenSq;
        let xx, yy;
        if (param < 0) { xx = x1; yy = y1; }
        else if (param > 1) { xx = x2; yy = y2; }
        else { xx = x1 + param * C; yy = y1 + param * D; }
        return Math.hypot(px - xx, py - yy);
    },
    
    // Format number for display
    fmt: (num, decimals = 2) => {
        if (Math.abs(num) < 0.0001) return '0';
        return Number(num.toFixed(decimals)).toString();
    },
    
    // Degrees to radians
    deg2rad: (deg) => deg * Math.PI / 180,
    
    // Radians to degrees
    rad2deg: (rad) => rad * 180 / Math.PI,
    
    // Normalize angle to [0, 2π)
    normAngle: (angle) => {
        while (angle < 0) angle += 2 * Math.PI;
        while (angle >= 2 * Math.PI) angle -= 2 * Math.PI;
        return angle;
    }
};

// =========================================
// Base Geometry Object
// =========================================
class GeometryObject {
    constructor(type, options = {}) {
        this.id = options.id || Utils.uid();
        this.type = type;
        this.layer = options.layer || 'default';
        this.visible = true;
        this.locked = false;
        this.selected = false;
        this.label = options.label || '';
        this.showLabel = options.showLabel !== false;
        this.color = options.color || '#1e1e1e';
        this.strokeWidth = options.strokeWidth || 2;
        this.fillColor = options.fillColor || 'transparent';
        this.fillOpacity = options.fillOpacity || 0.1;
        this.dashPattern = options.dashPattern || [];
        this.zIndex = options.zIndex || 0;
        this.metadata = options.metadata || {};
        this.createdAt = Date.now();
        this.updatedAt = Date.now();
    }
    
    // Clone object
    clone() {
        const cloned = new this.constructor({ ...this });
        cloned.id = Utils.uid();
        cloned.selected = false;
        return cloned;
    }
    
    // Get bounds for selection/rendering
    getBounds() {
        return { x: 0, y: 0, w: 0, h: 0 };
    }
    
    // Check if point is inside/near object
    hitTest(x, y, tolerance = 10) {
        return false;
    }
    
    // Transform (move, scale, rotate)
    transform(matrix) {
        // To be implemented by subclasses
    }
    
    // Serialize for export
    toJSON() {
        return {
            id: this.id,
            type: this.type,
            layer: this.layer,
            visible: this.visible,
            locked: this.locked,
            label: this.label,
            showLabel: this.showLabel,
            color: this.color,
            strokeWidth: this.strokeWidth,
            fillColor: this.fillColor,
            fillOpacity: this.fillOpacity,
            dashPattern: this.dashPattern,
            zIndex: this.zIndex,
            metadata: this.metadata
        };
    }
    
    // Deserialize from JSON
    static fromJSON(data) {
        const obj = new this(data);
        return obj;
    }
}

// =========================================
// Point Object
// =========================================
class GeoPoint extends GeometryObject {
    constructor(x, y, options = {}) {
        super('point', options);
        this.x = x;
        this.y = y;
        this.radius = options.radius || 4;
        this.style = options.style || 'filled'; // 'filled', 'outlined', 'cross'
    }
    
    getBounds() {
        const r = this.radius + this.strokeWidth + 4;
        return {
            x: this.x - r,
            y: this.y - r,
            w: r * 2,
            h: r * 2
        };
    }
    
    hitTest(x, y, tolerance = 10) {
        return Utils.dist(this.x, this.y, x, y) <= (this.radius + tolerance);
    }
    
    move(dx, dy) {
        this.x += dx;
        this.y += dy;
        this.updatedAt = Date.now();
    }
    
    setPosition(x, y) {
        this.x = x;
        this.y = y;
        this.updatedAt = Date.now();
    }
    
    transform(matrix) {
        const { a, b, c, d, e, f } = matrix;
        const nx = a * this.x + c * this.y + e;
        const ny = b * this.x + d * this.y + f;
        this.x = nx;
        this.y = ny;
        this.updatedAt = Date.now();
    }
    
    toJSON() {
        return {
            ...super.toJSON(),
            x: this.x,
            y: this.y,
            radius: this.radius,
            style: this.style
        };
    }
    
    static fromJSON(data) {
        const point = new GeoPoint(data.x, data.y, data);
        return point;
    }
}

// =========================================
// Line Object (infinite line)
// =========================================
class GeoLine extends GeometryObject {
    constructor(p1, p2, options = {}) {
        super('line', options);
        this.p1 = p1; // GeoPoint reference or {x, y}
        this.p2 = p2; // GeoPoint reference or {x, y}
        this.extend = options.extend !== false; // extend infinitely
    }
    
    // Get actual coordinates (resolve point references)
    getCoords(pointsMap) {
        const getPoint = (p) => {
            if (p instanceof GeoPoint) return p;
            if (typeof p === 'string') return pointsMap.get(p);
            return p; // assume {x, y}
        };
        return {
            p1: getPoint(this.p1),
            p2: getPoint(this.p2)
        };
    }
    
    getBounds() {
        // Return large bounds for infinite line
        return { x: -1e6, y: -1e6, w: 2e6, h: 2e6 };
    }
    
    hitTest(x, y, tolerance = 10) {
        // For infinite line, check distance to line
        return false; // Will be handled by renderer
    }
    
    toJSON() {
        return {
            ...super.toJSON(),
            p1: this.p1 instanceof GeoPoint ? this.p1.id : this.p1,
            p2: this.p2 instanceof GeoPoint ? this.p2.id : this.p2,
            extend: this.extend
        };
    }
}

// =========================================
// Segment Object (finite line)
// =========================================
class GeoSegment extends GeometryObject {
    constructor(p1, p2, options = {}) {
        super('segment', options);
        this.p1 = p1;
        this.p2 = p2;
        this.showLength = options.showLength || false;
        this.markers = options.markers || []; // '>', '>>', '|', '||' for congruence
    }
    
    getCoords(pointsMap) {
        const getPoint = (p) => {
            if (p instanceof GeoPoint) return p;
            if (typeof p === 'string') return pointsMap.get(p);
            return p;
        };
        return {
            p1: getPoint(this.p1),
            p2: getPoint(this.p2)
        };
    }
    
    getBounds(pointsMap) {
        const { p1, p2 } = this.getCoords(pointsMap);
        if (!p1 || !p2) return { x: 0, y: 0, w: 0, h: 0 };
        const minX = Math.min(p1.x, p2.x);
        const minY = Math.min(p1.y, p2.y);
        const maxX = Math.max(p1.x, p2.x);
        const maxY = Math.max(p1.y, p2.y);
        const pad = this.strokeWidth + 6;
        return {
            x: minX - pad,
            y: minY - pad,
            w: maxX - minX + pad * 2,
            h: maxY - minY + pad * 2
        };
    }
    
    length(pointsMap) {
        const { p1, p2 } = this.getCoords(pointsMap);
        if (!p1 || !p2) return 0;
        return Utils.dist(p1.x, p1.y, p2.x, p2.y);
    }
    
    midpoint(pointsMap) {
        const { p1, p2 } = this.getCoords(pointsMap);
        if (!p1 || !p2) return { x: 0, y: 0 };
        return {
            x: (p1.x + p2.x) / 2,
            y: (p1.y + p2.y) / 2
        };
    }
    
    hitTest(x, y, tolerance = 10) {
        return false; // Handled by renderer with pointsMap
    }
    
    hitTestWithPoints(x, y, pointsMap, tolerance = 10) {
        const { p1, p2 } = this.getCoords(pointsMap);
        if (!p1 || !p2) return false;
        return Utils.pointLineDist(x, y, p1.x, p1.y, p2.x, p2.y) <= tolerance;
    }
    
    toJSON() {
        return {
            ...super.toJSON(),
            p1: this.p1 instanceof GeoPoint ? this.p1.id : this.p1,
            p2: this.p2 instanceof GeoPoint ? this.p2.id : this.p2,
            showLength: this.showLength,
            markers: this.markers
        };
    }
}

// =========================================
// Ray Object
// =========================================
class GeoRay extends GeometryObject {
    constructor(origin, through, options = {}) {
        super('ray', options);
        this.origin = origin;
        this.through = through;
    }
    
    getCoords(pointsMap) {
        const getPoint = (p) => {
            if (p instanceof GeoPoint) return p;
            if (typeof p === 'string') return pointsMap.get(p);
            return p;
        };
        return {
            origin: getPoint(this.origin),
            through: getPoint(this.through)
        };
    }
    
    toJSON() {
        return {
            ...super.toJSON(),
            origin: this.origin instanceof GeoPoint ? this.origin.id : this.origin,
            through: this.through instanceof GeoPoint ? this.through.id : this.through
        };
    }
}

// =========================================
// Circle Object
// =========================================
class GeoCircle extends GeometryObject {
    constructor(center, radiusPoint, options = {}) {
        super('circle', options);
        this.center = center;
        this.radiusPoint = radiusPoint; // point on circumference
        this.radius = options.radius || 0; // explicit radius if no radiusPoint
    }
    
    getCoords(pointsMap) {
        const getPoint = (p) => {
            if (p instanceof GeoPoint) return p;
            if (typeof p === 'string') return pointsMap.get(p);
            return p;
        };
        const center = getPoint(this.center);
        const radiusPoint = getPoint(this.radiusPoint);
        let radius = this.radius;
        if (center && radiusPoint && radius === 0) {
            radius = Utils.dist(center.x, center.y, radiusPoint.x, radiusPoint.y);
        }
        return { center, radiusPoint, radius };
    }
    
    getRadius(pointsMap) {
        const { center, radiusPoint, radius } = this.getCoords(pointsMap);
        if (radius > 0) return radius;
        if (center && radiusPoint) {
            return Utils.dist(center.x, center.y, radiusPoint.x, radiusPoint.y);
        }
        return 0;
    }
    
    getBounds(pointsMap) {
        const { center, radius } = this.getCoords(pointsMap);
        if (!center || radius === 0) return { x: 0, y: 0, w: 0, h: 0 };
        const pad = this.strokeWidth + 6;
        return {
            x: center.x - radius - pad,
            y: center.y - radius - pad,
            w: radius * 2 + pad * 2,
            h: radius * 2 + pad * 2
        };
    }
    
    hitTestWithPoints(x, y, pointsMap, tolerance = 10) {
        const { center, radius } = this.getCoords(pointsMap);
        if (!center || radius === 0) return false;
        const d = Utils.dist(center.x, center.y, x, y);
        return Math.abs(d - radius) <= tolerance;
    }
    
    toJSON() {
        return {
            ...super.toJSON(),
            center: this.center instanceof GeoPoint ? this.center.id : this.center,
            radiusPoint: this.radiusPoint instanceof GeoPoint ? this.radiusPoint.id : this.radiusPoint,
            radius: this.radius
        };
    }
}

// =========================================
// Arc Object
// =========================================
class GeoArc extends GeometryObject {
    constructor(center, startPoint, endPoint, options = {}) {
        super('arc', options);
        this.center = center;
        this.startPoint = startPoint;
        this.endPoint = endPoint;
        this.clockwise = options.clockwise || false;
        this.showAngle = options.showAngle || false;
    }
    
    getCoords(pointsMap) {
        const getPoint = (p) => {
            if (p instanceof GeoPoint) return p;
            if (typeof p === 'string') return pointsMap.get(p);
            return p;
        };
        return {
            center: getPoint(this.center),
            startPoint: getPoint(this.startPoint),
            endPoint: getPoint(this.endPoint)
        };
    }
    
    getAngles(pointsMap) {
        const { center, startPoint, endPoint } = this.getCoords(pointsMap);
        if (!center || !startPoint || !endPoint) return { start: 0, end: 0 };
        const startAngle = Math.atan2(startPoint.y - center.y, startPoint.x - center.x);
        const endAngle = Math.atan2(endPoint.y - center.y, endPoint.x - center.x);
        return { start: startAngle, end: endAngle };
    }
    
    getRadius(pointsMap) {
        const { center, startPoint } = this.getCoords(pointsMap);
        if (!center || !startPoint) return 0;
        return Utils.dist(center.x, center.y, startPoint.x, startPoint.y);
    }
    
    toJSON() {
        return {
            ...super.toJSON(),
            center: this.center instanceof GeoPoint ? this.center.id : this.center,
            startPoint: this.startPoint instanceof GeoPoint ? this.startPoint.id : this.startPoint,
            endPoint: this.endPoint instanceof GeoPoint ? this.endPoint.id : this.endPoint,
            clockwise: this.clockwise,
            showAngle: this.showAngle
        };
    }
}

// =========================================
// Polygon Object
// =========================================
class GeoPolygon extends GeometryObject {
    constructor(points, options = {}) {
        super('polygon', options);
        this.points = points || []; // Array of GeoPoint refs or {x, y}
        this.closed = options.closed !== false;
        this.showArea = options.showArea || false;
        this.showPerimeter = options.showPerimeter || false;
    }
    
    getCoords(pointsMap) {
        const getPoint = (p) => {
            if (p instanceof GeoPoint) return p;
            if (typeof p === 'string') return pointsMap.get(p);
            return p;
        };
        return this.points.map(p => getPoint(p)).filter(p => p !== undefined);
    }
    
    getBounds(pointsMap) {
        const coords = this.getCoords(pointsMap);
        if (coords.length === 0) return { x: 0, y: 0, w: 0, h: 0 };
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        coords.forEach(p => {
            minX = Math.min(minX, p.x);
            minY = Math.min(minY, p.y);
            maxX = Math.max(maxX, p.x);
            maxY = Math.max(maxY, p.y);
        });
        const pad = this.strokeWidth + 6;
        return {
            x: minX - pad,
            y: minY - pad,
            w: maxX - minX + pad * 2,
            h: maxY - minY + pad * 2
        };
    }
    
    area(pointsMap) {
        const coords = this.getCoords(pointsMap);
        if (coords.length < 3) return 0;
        let area = 0;
        for (let i = 0; i < coords.length; i++) {
            const j = (i + 1) % coords.length;
            area += coords[i].x * coords[j].y - coords[j].x * coords[i].y;
        }
        return Math.abs(area) / 2;
    }
    
    perimeter(pointsMap) {
        const coords = this.getCoords(pointsMap);
        if (coords.length < 2) return 0;
        let perim = 0;
        for (let i = 0; i < coords.length; i++) {
            const j = (i + 1) % coords.length;
            perim += Utils.dist(coords[i].x, coords[i].y, coords[j].x, coords[j].y);
        }
        return this.closed ? perim : perim - Utils.dist(
            coords[coords.length-1].x, coords[coords.length-1].y,
            coords[0].x, coords[0].y
        );
    }
    
    hitTestWithPoints(x, y, pointsMap, tolerance = 10) {
        const coords = this.getCoords(pointsMap);
        if (coords.length < 2) return false;
        
        // Check edges
        for (let i = 0; i < coords.length; i++) {
            const j = (i + 1) % coords.length;
            if (!this.closed && i === coords.length - 1) break;
            if (Utils.pointLineDist(x, y, coords[i].x, coords[i].y, coords[j].x, coords[j].y) <= tolerance) {
                return true;
            }
        }
        
        // Check if inside (for filled polygons)
        if (this.fillColor !== 'transparent' && coords.length >= 3) {
            return this.pointInPolygon(x, y, coords);
        }
        return false;
    }
    
    pointInPolygon(x, y, coords) {
        let inside = false;
        for (let i = 0, j = coords.length - 1; i < coords.length; j = i++) {
            const xi = coords[i].x, yi = coords[i].y;
            const xj = coords[j].x, yj = coords[j].y;
            const intersect = ((yi > y) !== (yj > y)) &&
                (x < (xj - xi) * (y - yi) / (yj - yi) + xi);
            if (intersect) inside = !inside;
        }
        return inside;
    }
    
    toJSON() {
        return {
            ...super.toJSON(),
            points: this.points.map(p => p instanceof GeoPoint ? p.id : p),
            closed: this.closed,
            showArea: this.showArea,
            showPerimeter: this.showPerimeter
        };
    }
}

// =========================================
// Angle Object
// =========================================
class GeoAngle extends GeometryObject {
    constructor(vertex, point1, point2, options = {}) {
        super('angle', options);
        this.vertex = vertex;    // Vertex point (where angle is)
        this.point1 = point1;    // First ray point
        this.point2 = point2;    // Second ray point
        this.radius = options.radius || 30; // Display radius
        this.showMeasure = options.showMeasure !== false;
        this.angleType = options.angleType || 'interior'; // 'interior', 'exterior', 'reflex'
    }
    
    getCoords(pointsMap) {
        const getPoint = (p) => {
            if (p instanceof GeoPoint) return p;
            if (typeof p === 'string') return pointsMap.get(p);
            return p;
        };
        return {
            vertex: getPoint(this.vertex),
            point1: getPoint(this.point1),
            point2: getPoint(this.point2)
        };
    }
    
    getAngle(pointsMap) {
        const { vertex, point1, point2 } = this.getCoords(pointsMap);
        if (!vertex || !point1 || !point2) return 0;
        return Utils.angle(point1.x, point1.y, vertex.x, vertex.y, point2.x, point2.y);
    }
    
    getAngleDegrees(pointsMap) {
        return Utils.rad2deg(this.getAngle(pointsMap));
    }
    
    getBounds(pointsMap) {
        const { vertex } = this.getCoords(pointsMap);
        if (!vertex) return { x: 0, y: 0, w: 0, h: 0 };
        const r = this.radius + this.strokeWidth + 10;
        return {
            x: vertex.x - r,
            y: vertex.y - r,
            w: r * 2,
            h: r * 2
        };
    }
    
    toJSON() {
        return {
            ...super.toJSON(),
            vertex: this.vertex instanceof GeoPoint ? this.vertex.id : this.vertex,
            point1: this.point1 instanceof GeoPoint ? this.point1.id : this.point1,
            point2: this.point2 instanceof GeoPoint ? this.point2.id : this.point2,
            radius: this.radius,
            showMeasure: this.showMeasure,
            angleType: this.angleType
        };
    }
}

// =========================================
// Text Object
// =========================================
class GeoText extends GeometryObject {
    constructor(x, y, text, options = {}) {
        super('text', options);
        this.x = x;
        this.y = y;
        this.text = text;
        this.fontSize = options.fontSize || 14;
        this.fontFamily = options.fontFamily || 'serif';
        this.fontWeight = options.fontWeight || 'normal';
        this.fontStyle = options.fontStyle || 'normal';
        this.align = options.align || 'left'; // left, center, right
        this.baseline = options.baseline || 'alphabetic'; // top, middle, bottom
        this.rotation = options.rotation || 0;
    }
    
    getBounds() {
        // Approximate bounds
        const w = this.text.length * this.fontSize * 0.6;
        const h = this.fontSize * 1.5;
        return {
            x: this.x - (this.align === 'center' ? w/2 : this.align === 'right' ? w : 0),
            y: this.y - h,
            w: w,
            h: h
        };
    }
    
    hitTest(x, y, tolerance = 10) {
        const bounds = this.getBounds();
        return x >= bounds.x - tolerance && x <= bounds.x + bounds.w + tolerance &&
               y >= bounds.y - tolerance && y <= bounds.y + bounds.h + tolerance;
    }
    
    move(dx, dy) {
        this.x += dx;
        this.y += dy;
        this.updatedAt = Date.now();
    }
    
    toJSON() {
        return {
            ...super.toJSON(),
            x: this.x,
            y: this.y,
            text: this.text,
            fontSize: this.fontSize,
            fontFamily: this.fontFamily,
            fontWeight: this.fontWeight,
            fontStyle: this.fontStyle,
            align: this.align,
            baseline: this.baseline,
            rotation: this.rotation
        };
    }
}

// =========================================
// Layer Class
// =========================================
class Layer {
    constructor(name, options = {}) {
        this.id = options.id || Utils.uid();
        this.name = name;
        this.visible = options.visible !== false;
        this.locked = options.locked || false;
        this.color = options.color || '#2563eb';
        this.objects = []; // Array of object IDs
        this.createdAt = Date.now();
    }
    
    addObject(objId) {
        if (!this.objects.includes(objId)) {
            this.objects.push(objId);
        }
    }
    
    removeObject(objId) {
        const idx = this.objects.indexOf(objId);
        if (idx >= 0) this.objects.splice(idx, 1);
    }
    
    toJSON() {
        return {
            id: this.id,
            name: this.name,
            visible: this.visible,
            locked: this.locked,
            color: this.color,
            objects: this.objects
        };
    }
    
    static fromJSON(data) {
        const layer = new Layer(data.name, data);
        layer.objects = data.objects || [];
        return layer;
    }
}

// =========================================
// Document/Scene Manager
// =========================================
class GeometryScene {
    constructor() {
        this.objects = new Map(); // id -> GeometryObject
        this.layers = new Map();  // id -> Layer
        this.pointsMap = new Map(); // id -> GeoPoint (for quick lookup)
        this.selection = new Set(); // selected object IDs
        this.history = new HistoryManager(this);
        this.gridSize = 20;
        this.snapEnabled = true;
        this.nextLabelChar = 'A'.charCodeAt(0);
        
        // Create default layer
        const defaultLayer = new Layer('Lớp 1', { id: 'default' });
        this.layers.set('default', defaultLayer);
    }
    
    // Object management
    addObject(obj) {
        this.objects.set(obj.id, obj);
        if (obj.type === 'point') {
            this.pointsMap.set(obj.id, obj);
        }
        
        const layer = this.layers.get(obj.layer);
        if (layer) {
            layer.addObject(obj.id);
        } else {
            // Create layer if not exists
            const newLayer = new Layer(obj.layer, { id: obj.layer });
            this.layers.set(obj.layer, newLayer);
            newLayer.addObject(obj.id);
        }
        
        this.history.push({ type: 'add', objectId: obj.id });
        return obj;
    }
    
    removeObject(id) {
        const obj = this.objects.get(id);
        if (!obj) return false;
        
        this.objects.delete(id);
        this.pointsMap.delete(id);
        this.selection.delete(id);
        
        // Remove from layer
        const layer = this.layers.get(obj.layer);
        if (layer) {
            layer.removeObject(id);
        }
        
        this.history.push({ type: 'remove', object: obj.toJSON() });
        return true;
    }
    
    getObject(id) {
        return this.objects.get(id);
    }
    
    getObjectsByLayer(layerId) {
        const layer = this.layers.get(layerId);
        if (!layer) return [];
        return layer.objects.map(id => this.objects.get(id)).filter(Boolean);
    }
    
    getAllObjects() {
        return Array.from(this.objects.values());
    }
    
    // Selection
    select(id, multi = false) {
        if (!multi) this.clearSelection();
        const obj = this.objects.get(id);
        if (obj && !obj.locked) {
            this.selection.add(id);
            obj.selected = true;
        }
    }
    
    deselect(id) {
        const obj = this.objects.get(id);
        if (obj) {
            this.selection.delete(id);
            obj.selected = false;
        }
    }
    
    clearSelection() {
        this.selection.forEach(id => {
            const obj = this.objects.get(id);
            if (obj) obj.selected = false;
        });
        this.selection.clear();
    }
    
    getSelected() {
        return Array.from(this.selection).map(id => this.objects.get(id)).filter(Boolean);
    }
    
    // Layer management
    addLayer(name) {
        const layer = new Layer(name);
        this.layers.set(layer.id, layer);
        return layer;
    }
    
    removeLayer(layerId) {
        if (layerId === 'default') return false;
        const layer = this.layers.get(layerId);
        if (!layer) return false;
        
        // Move objects to default layer
        layer.objects.forEach(objId => {
            const obj = this.objects.get(objId);
            if (obj) {
                obj.layer = 'default';
                const defLayer = this.layers.get('default');
                if (defLayer) defLayer.addObject(objId);
            }
        });
        
        this.layers.delete(layerId);
        return true;
    }
    
    // Grid & Snap
    snapPoint(x, y) {
        if (!this.snapEnabled) return { x, y };
        return {
            x: Utils.snap(x, this.gridSize),
            y: Utils.snap(y, this.gridSize)
        };
    }
    
    // Next auto label
    getNextLabel() {
        let label = '';
        let n = this.nextLabelChar - 'A'.charCodeAt(0);
        while (n >= 0) {
            label = String.fromCharCode('A'.charCodeAt(0) + (n % 26)) + label;
            n = Math.floor(n / 26) - 1;
        }
        this.nextLabelChar++;
        // Skip if label already used
        while (this.getAllObjects().some(o => o.label === label)) {
            this.nextLabelChar++;
            n = this.nextLabelChar - 'A'.charCodeAt(0);
            label = '';
            while (n >= 0) {
                label = String.fromCharCode('A'.charCodeAt(0) + (n % 26)) + label;
                n = Math.floor(n / 26) - 1;
            }
        }
        return label;
    }
    
    // Serialization
    toJSON() {
        return {
            objects: Array.from(this.objects.values()).map(o => o.toJSON()),
            layers: Array.from(this.layers.values()).map(l => l.toJSON()),
            gridSize: this.gridSize,
            snapEnabled: this.snapEnabled
        };
    }
    
    static fromJSON(data) {
        const scene = new GeometryScene();
        
        // Load layers first
        data.layers.forEach(lData => {
            const layer = Layer.fromJSON(lData);
            scene.layers.set(layer.id, layer);
        });
        
        // Load objects
        data.objects.forEach(oData => {
            let obj;
            switch (oData.type) {
                case 'point': obj = GeoPoint.fromJSON(oData); break;
                case 'segment': obj = GeoSegment.fromJSON(oData); break;
                case 'line': obj = GeoLine.fromJSON(oData); break;
                case 'ray': obj = GeoRay.fromJSON(oData); break;
                case 'circle': obj = GeoCircle.fromJSON(oData); break;
                case 'arc': obj = GeoArc.fromJSON(oData); break;
                case 'polygon': obj = GeoPolygon.fromJSON(oData); break;
                case 'angle': obj = GeoAngle.fromJSON(oData); break;
                case 'text': obj = GeoText.fromJSON(oData); break;
                default: return;
            }
            scene.objects.set(obj.id, obj);
            if (obj.type === 'point') {
                scene.pointsMap.set(obj.id, obj);
            }
        });
        
        scene.gridSize = data.gridSize || 20;
        scene.snapEnabled = data.snapEnabled !== false;
        
        // Rebuild layer object lists
        scene.layers.forEach(layer => {
            layer.objects = layer.objects.filter(id => scene.objects.has(id));
        });
        
        return scene;
    }
}

// =========================================
// History Manager (Undo/Redo)
// =========================================
class HistoryManager {
    constructor(scene) {
        this.scene = scene;
        this.past = [];   // Undo stack
        this.future = []; // Redo stack
        this.maxSize = 50;
        this.enabled = true;
    }
    
    push(action) {
        if (!this.enabled) return;
        this.past.push(action);
        if (this.past.length > this.maxSize) {
            this.past.shift();
        }
        this.future = []; // Clear redo stack on new action
    }
    
    undo() {
        if (this.past.length === 0) return false;
        const action = this.past.pop();
        this.enabled = false;
        
        switch (action.type) {
            case 'add':
                this.scene.removeObject(action.objectId);
                break;
            case 'remove':
                const obj = this.restoreObject(action.object);
                this.scene.addObject(obj);
                break;
            case 'move':
                const movedObj = this.scene.getObject(action.objectId);
                if (movedObj) {
                    movedObj.setPosition(action.oldX, action.oldY);
                }
                break;
            case 'modify':
                const modObj = this.scene.getObject(action.objectId);
                if (modObj) {
                    Object.assign(modObj, action.oldProps);
                }
                break;
        }
        
        this.future.push(action);
        this.enabled = true;
        return true;
    }
    
    redo() {
        if (this.future.length === 0) return false;
        const action = this.future.pop();
        this.enabled = false;
        
        switch (action.type) {
            case 'add':
                const obj = this.restoreObject(action.object);
                this.scene.addObject(obj);
                break;
            case 'remove':
                this.scene.removeObject(action.objectId);
                break;
            case 'move':
                const movedObj = this.scene.getObject(action.objectId);
                if (movedObj) {
                    movedObj.setPosition(action.newX, action.newY);
                }
                break;
            case 'modify':
                const modObj = this.scene.getObject(action.objectId);
                if (modObj) {
                    Object.assign(modObj, action.newProps);
                }
                break;
        }
        
        this.past.push(action);
        this.enabled = true;
        return true;
    }
    
    restoreObject(data) {
        let obj;
        switch (data.type) {
            case 'point': obj = GeoDraw.GeoPoint.fromJSON(data); break;
            case 'segment': obj = GeoDraw.GeoSegment.fromJSON(data); break;
            case 'line': obj = GeoDraw.GeoLine.fromJSON(data); break;
            case 'ray': obj = GeoDraw.GeoRay.fromJSON(data); break;
            case 'circle': obj = GeoDraw.GeoCircle.fromJSON(data); break;
            case 'arc': obj = GeoDraw.GeoArc.fromJSON(data); break;
            case 'polygon': obj = GeoDraw.GeoPolygon.fromJSON(data); break;
            case 'angle': obj = GeoDraw.GeoAngle.fromJSON(data); break;
            case 'text': obj = GeoDraw.GeoText.fromJSON(data); break;
        }
        return obj;
    }
    
    recordMove(objectId, oldX, oldY, newX, newY) {
        this.push({ type: 'move', objectId, oldX, oldY, newX, newY });
    }
    
    recordModify(objectId, oldProps, newProps) {
        this.push({ type: 'modify', objectId, oldProps, newProps });
    }
    
    canUndo() { return this.past.length > 0; }
    canRedo() { return this.future.length > 0; }
    clear() { this.past = []; this.future = []; }
}

// Export for use in other modules
window.GeoDraw = window.GeoDraw || {};
window.GeoDraw.Utils = Utils;
window.GeoDraw.GeometryObject = GeometryObject;
window.GeoDraw.GeoPoint = GeoPoint;
window.GeoDraw.GeoLine = GeoLine;
window.GeoDraw.GeoSegment = GeoSegment;
window.GeoDraw.GeoRay = GeoRay;
window.GeoDraw.GeoCircle = GeoCircle;
window.GeoDraw.GeoArc = GeoArc;
window.GeoDraw.GeoPolygon = GeoPolygon;
window.GeoDraw.GeoAngle = GeoAngle;
window.GeoDraw.GeoText = GeoText;
window.GeoDraw.Layer = Layer;
window.GeoDraw.GeometryScene = GeometryScene;
window.GeoDraw.HistoryManager = HistoryManager;