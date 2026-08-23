/**
 * GeoDraw - History Manager (Undo/Redo)
 * Quản lý lịch sử thay đổi cho undo/redo
 */

class HistoryManager {
    constructor(scene) {
        this.scene = scene;
        this.past = [];   // Undo stack
        this.future = []; // Redo stack
        this.maxSize = 100;
        this.enabled = true;
        this.batchMode = false;
        this.batchActions = [];
    }
    
    // Start a batch operation (multiple changes treated as one undo)
    beginBatch() {
        this.batchMode = true;
        this.batchActions = [];
    }
    
    // End batch and push to history
    endBatch() {
        if (this.batchMode && this.batchActions.length > 0) {
            this.past.push({ type: 'batch', actions: [...this.batchActions] });
            if (this.past.length > this.maxSize) {
                this.past.shift();
            }
            this.future = [];
        }
        this.batchMode = false;
        this.batchActions = [];
    }
    
    // Push action to history
    push(action) {
        if (!this.enabled) return;
        
        if (this.batchMode) {
            this.batchActions.push(action);
        } else {
            this.past.push(action);
            if (this.past.length > this.maxSize) {
                this.past.shift();
            }
            this.future = [];
        }
    }
    
    // Undo last action
    undo() {
        if (this.past.length === 0) return false;
        
        const action = this.past.pop();
        this.enabled = false;
        
        try {
            this.executeUndo(action);
            this.future.push(action);
        } catch (e) {
            console.error('Undo error:', e);
            // Restore action to past on error
            this.past.push(action);
        }
        
        this.enabled = true;
        return true;
    }
    
    // Redo last undone action
    redo() {
        if (this.future.length === 0) return false;
        
        const action = this.future.pop();
        this.enabled = false;
        
        try {
            this.executeRedo(action);
            this.past.push(action);
        } catch (e) {
            console.error('Redo error:', e);
            this.future.push(action);
        }
        
        this.enabled = true;
        return true;
    }
    
    // Execute undo for a single action
    executeUndo(action) {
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
                if (movedObj && typeof movedObj.setPosition === 'function') {
                    movedObj.setPosition(action.oldX, action.oldY);
                    movedObj.updatedAt = Date.now();
                }
                break;
                
            case 'modify':
                const modObj = this.scene.getObject(action.objectId);
                if (modObj) {
                    Object.assign(modObj, action.oldProps);
                    modObj.updatedAt = Date.now();
                }
                break;
                
            case 'property':
                const propObj = this.scene.getObject(action.objectId);
                if (propObj) {
                    propObj[action.property] = action.oldValue;
                    propObj.updatedAt = Date.now();
                }
                break;
                
            case 'batch':
                // Undo batch actions in reverse order
                for (let i = action.actions.length - 1; i >= 0; i--) {
                    this.executeUndo(action.actions[i]);
                }
                break;
                
            case 'select':
                // Selection changes don't need full undo usually
                break;
                
            case 'layer':
                // Layer operations
                if (action.subType === 'add') {
                    this.scene.removeLayer(action.layerId);
                } else if (action.subType === 'remove') {
                    const layer = GeoDraw.Layer.fromJSON(action.layerData);
                    this.scene.layers.set(layer.id, layer);
                    // Move objects back
                    layer.objects.forEach(objId => {
                        const obj = this.scene.getObject(objId);
                        if (obj) obj.layer = layer.id;
                    });
                }
                break;
        }
    }
    
    // Execute redo for a single action
    executeRedo(action) {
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
                if (movedObj && typeof movedObj.setPosition === 'function') {
                    movedObj.setPosition(action.newX, action.newY);
                    movedObj.updatedAt = Date.now();
                }
                break;
                
            case 'modify':
                const modObj = this.scene.getObject(action.objectId);
                if (modObj) {
                    Object.assign(modObj, action.newProps);
                    modObj.updatedAt = Date.now();
                }
                break;
                
            case 'property':
                const propObj = this.scene.getObject(action.objectId);
                if (propObj) {
                    propObj[action.property] = action.newValue;
                    propObj.updatedAt = Date.now();
                }
                break;
                
            case 'batch':
                // Redo batch actions in order
                action.actions.forEach(a => this.executeRedo(a));
                break;
                
            case 'layer':
                if (action.subType === 'add') {
                    const layer = GeoDraw.Layer.fromJSON(action.layerData);
                    this.scene.layers.set(layer.id, layer);
                    layer.objects.forEach(objId => {
                        const obj = this.scene.getObject(objId);
                        if (obj) obj.layer = layer.id;
                    });
                } else if (action.subType === 'remove') {
                    this.scene.removeLayer(action.layerId);
                }
                break;
        }
    }
    
    // Restore object from JSON data
    restoreObject(data) {
        if (!data || !data.type) return null;
        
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
            default: return null;
        }
        return obj;
    }
    
    // =========================================
    // Convenience methods for common actions
    // =========================================
    
    recordAdd(object) {
        this.push({ type: 'add', objectId: object.id, object: object.toJSON() });
    }
    
    recordRemove(object) {
        this.push({ type: 'remove', objectId: object.id, object: object.toJSON() });
    }
    
    recordMove(objectId, oldX, oldY, newX, newY) {
        this.push({ type: 'move', objectId, oldX, oldY, newX, newY });
    }
    
    recordModify(objectId, oldProps, newProps) {
        this.push({ type: 'modify', objectId, oldProps, newProps });
    }
    
    recordPropertyChange(objectId, property, oldValue, newValue) {
        this.push({ type: 'property', objectId, property, oldValue, newValue });
    }
    
    recordLayerAdd(layer) {
        this.push({ type: 'layer', subType: 'add', layerId: layer.id, layerData: layer.toJSON() });
    }
    
    recordLayerRemove(layer) {
        this.push({ type: 'layer', subType: 'remove', layerId: layer.id, layerData: layer.toJSON() });
    }
    
    // Check if can undo/redo
    canUndo() { return this.past.length > 0; }
    canRedo() { return this.future.length > 0; }
    
    // Clear history
    clear() {
        this.past = [];
        this.future = [];
    }
    
    // Get history size
    getHistorySize() {
        return { past: this.past.length, future: this.future.length };
    }
    
    // Serialize history (for saving)
    toJSON() {
        return {
            past: this.past,
            future: this.future
        };
    }
    
    // Deserialize history (not commonly needed)
    fromJSON(data) {
        this.past = data.past || [];
        this.future = data.future || [];
    }
}

// Export
window.GeoDraw = window.GeoDraw || {};
window.GeoDraw.HistoryManager = HistoryManager;