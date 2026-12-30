var e=[{id:`flowchart`,label:`Flowchart`,kind:`flowchart`,code:`flowchart TD
    A([Start]) --> B{Input valid?}
    B -- Yes --> C[Process data]
    B -- No --> D[Show error]
    C --> E[(Save result)]
    D --> F([End])
    E --> F`},{id:`sequence`,label:`Sequence`,kind:`sequence`,code:`sequenceDiagram
    participant U as User
    participant A as App
    participant S as Server
    U->>A: Click export
    A->>S: POST /render
    S-->>A: 200 SVG
    A-->>U: Download file`},{id:`er`,label:`ER diagram`,kind:`er`,code:`erDiagram
    CUSTOMER ||--o{ ORDER : places
    ORDER ||--|{ LINE_ITEM : contains
    PRODUCT ||--o{ LINE_ITEM : "listed in"
    CUSTOMER {
        int id PK
        string name
        string email
    }
    ORDER {
        int id PK
        date created
    }`},{id:`gantt`,label:`Gantt`,kind:`gantt`,code:`gantt
    title Project timeline
    dateFormat YYYY-MM-DD
    section Design
    Research      :done,    r1, 2026-01-01, 5d
    Wireframes    :active,  w1, after r1, 4d
    section Build
    Implement     :         b1, after w1, 10d
    QA            :         q1, after b1, 5d`},{id:`class`,label:`Class`,kind:`class`,code:`classDiagram
    class Shape {
      +String id
      +area() float
    }
    class Circle {
      +float radius
      +area() float
    }
    class Rect {
      +float w
      +float h
      +area() float
    }
    Shape <|-- Circle
    Shape <|-- Rect`}];function t(e){let t=e.split(`
`).map(e=>e.trim()).find(e=>e.length>0&&!e.startsWith(`%%`));return t?t.split(/\s+/)[0]?.toLowerCase()??``:``}function n(e){let t=e.trim(),n=t.match(/^```(?:mermaid)?\s*\n([\s\S]*?)\n```$/i);return n?.[1]?n[1].trim():t}function r(e){return`oriz-${(t(e)||`diagram`).replace(/[^a-z0-9]/gi,``)||`diagram`}`}export{r as n,n as r,e as t};