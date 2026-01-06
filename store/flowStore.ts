import { create } from "zustand";
import {
  Edge,
  Node,
  OnNodesChange,
  OnEdgesChange,
  Connection,
  addEdge,
  applyNodeChanges,
  applyEdgeChanges
} from "reactflow";

interface FlowState {
  nodes: Node[];
  edges: Edge[];

  onNodesChange: OnNodesChange;
  onEdgesChange: OnEdgesChange;
  onConnect: (connection: Connection) => void;
  isValidConnection: (connection: Connection) => boolean;

  addNode: (type: string) => void;
  addOutputNode: (sourceNodeId: string) => void;
  updateNodeData: (nodeId: string, data: Record<string, unknown>) => void;
  deleteNode: (nodeId: string) => void;
}

let nodeId = 1;

export const useFlowStore = create<FlowState>((set, get) => ({
  nodes: [],
  edges: [],

  onNodesChange: (changes) => {
    set({
      nodes: applyNodeChanges(changes, get().nodes)
    });
  },

  onEdgesChange: (changes) => {
    set({
      edges: applyEdgeChanges(changes, get().edges)
    });
  },

  // ✅ Updated connection validation to allow OutputNode -> LLMNode
  isValidConnection: (connection) => {
    const { nodes } = get();
    const sourceNode = nodes.find((n) => n.id === connection.source);
    const targetNode = nodes.find((n) => n.id === connection.target);

    if (!sourceNode || !targetNode) return false;
    if (!sourceNode.type || !targetNode.type) return false;

    const targetHandle = connection.targetHandle;
    if (!targetHandle) return false;

    // ---------- LLM INPUT RULES ----------
    if (targetNode.type === "llm") {
      if (targetHandle === "system" || targetHandle === "user") {
        // Allow TextNode OR OutputNode (with text) to connect
        return sourceNode.type === "text" || sourceNode.type === "output";
      }

      if (targetHandle === "images") {
        // Allow ImageNode OR OutputNode (with image) to connect
        return sourceNode.type === "image" || sourceNode.type === "output";
      }

      return false;
    }

    // ---------- OUTPUT RULES ----------
    if (targetNode.type === "output") {
      // Allow LLM, Text, Image, or even another OutputNode to connect
      return ["llm", "text", "image", "output"].includes(sourceNode.type);
    }

    return true;
  },

  onConnect: (connection) => {
    if (get().isValidConnection(connection)) {
      set({
        edges: addEdge(
          { ...connection, type: "smoothstep", animated: true },
          get().edges
        )
      });
    }
  },

  addNode: (type) => {
    const newNode: Node = {
      id: `node-${nodeId++}`,
      type,
      position: {
        x: Math.random() * 400,
        y: Math.random() * 400
      },
      data: type === "llm" ? { model: "gemini-2.5-flash", loading: false } : {}
    };

    set((state) => ({
      nodes: [...state.nodes, newNode]
    }));
  },

  updateNodeData: (nodeId, data) => {
    set((state) => ({
      nodes: state.nodes.map((node) =>
        node.id === nodeId
          ? { ...node, data: { ...node.data, ...data } }
          : node
      )
    }));
  },

  deleteNode: (nodeId) => {
    set((state) => ({
      nodes: state.nodes.filter((n) => n.id !== nodeId),
      edges: state.edges.filter(
        (e) => e.source !== nodeId && e.target !== nodeId
      )
    }));
  },

  addOutputNode: (sourceNodeId) => {
    const { nodes, edges } = get();

    const sourceNode = nodes.find((n) => n.id === sourceNodeId);
    if (!sourceNode) return;

    // ❌ Prevent duplicate output nodes
    const existing = edges.find(
      (e) => e.source === sourceNodeId &&
             nodes.find(n => n.id === e.target)?.type === "output"
    );

    if (existing) return;

    const outputNodeId = `node-${nodeId++}`;

    const outputNode: Node = {
      id: outputNodeId,
      type: "output",
      position: {
        x: sourceNode.position.x + 360,
        y: sourceNode.position.y
      },
      data: {}
    };

    set({
      nodes: [...nodes, outputNode],
      edges: [
        ...edges,
        {
          id: `edge-${sourceNodeId}-${outputNodeId}`,
          source: sourceNodeId,
          target: outputNodeId,
          type: "smoothstep",
          animated: true
        }
      ]
    });
  },
}));