use std::sync::{Arc, RwLock};

use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Event {
    Conns,
    Queue { size: usize },
    Agent { tool: String, conn: String, note: String },
    Migrate { id: String, table: String, done: u64, total: Option<u64>, state: String },
}

pub trait Sink: Send + Sync {
    fn send(&self, e: &Event);
}

#[derive(Default, Clone)]
pub struct Bus {
    sinks: Arc<RwLock<Vec<Arc<dyn Sink>>>>,
}

impl Bus {
    pub fn on(&self, s: Arc<dyn Sink>) {
        self.sinks.write().unwrap().push(s);
    }

    pub fn emit(&self, e: Event) {
        for s in self.sinks.read().unwrap().iter() {
            s.send(&e);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;

    #[derive(Default)]
    struct Spy(Mutex<Vec<String>>);

    impl Sink for Spy {
        fn send(&self, e: &Event) {
            self.0.lock().unwrap().push(serde_json::to_string(e).unwrap());
        }
    }

    #[test]
    fn every_listener_hears_the_event() {
        let bus = Bus::default();
        let a = Arc::new(Spy::default());
        let b = Arc::new(Spy::default());
        bus.on(a.clone());
        bus.on(b.clone());
        bus.emit(Event::Queue { size: 2 });
        assert_eq!(a.0.lock().unwrap()[0], r#"{"type":"queue","size":2}"#);
        assert_eq!(b.0.lock().unwrap().len(), 1);
    }
}
