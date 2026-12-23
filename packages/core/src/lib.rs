#[cfg(feature = "package")]
mod component;
#[cfg(feature = "package")]
mod component_watch;
mod contract;
pub mod edit;
pub mod journal;
mod package;
pub use contract::{CoreConfig, CoreEffect, CoreMessage, CoreState, CursorKeys, TerminalConstants};
pub use package::Core;
pub mod paths;
mod rules;
pub mod system;
pub mod terminal;
mod watch;
#[cfg(feature = "component")]
pub mod wit;
#[cfg(feature = "component")]
mod wit_calls;
#[cfg(feature = "component")]
mod wit_edits;
pub use watch::WatchPolicy;

use std::fmt::Display;

pub trait Package: Sized {
    type Config;
    type Message;
    type Effect;
    type State;
    type Error: Display;

    fn new(config: Self::Config) -> Result<Self, Self::Error>;
    fn step(&mut self, message: Self::Message) -> Result<Vec<Self::Effect>, Self::Error>;
    fn save(&self) -> Self::State;
    fn restore(state: Self::State) -> Result<Self, Self::Error>;
}

#[macro_export]
macro_rules! component {
    ($package:ty, $($interface:ident)::+) => {
        $crate::component!(@export $package, $($interface)::+, {
            fn create(
                config: <$package as $crate::Package>::Config,
            ) -> Result<$($interface)::+::Instance, String> {
                Self::wrap(<$package as $crate::Package>::new(config))
            }
        }, {
            fn restore(
                state: <$package as $crate::Package>::State,
            ) -> Result<$($interface)::+::Instance, String> {
                Self::wrap(<$package as $crate::Package>::restore(state))
            }

            fn save(&self) -> <$package as $crate::Package>::State {
                <$package as $crate::Package>::save(&self.0.borrow())
            }
        });
    };
    ($package:ty, $($interface:ident)::+, without config) => {
        $crate::component!(@export $package, $($interface)::+, {
            fn create() -> Result<$($interface)::+::Instance, String> {
                Self::wrap(<$package as $crate::Package>::new(Default::default()))
            }
        }, {
            fn restore(
                state: <$package as $crate::Package>::State,
            ) -> Result<$($interface)::+::Instance, String> {
                Self::wrap(<$package as $crate::Package>::restore(state))
            }

            fn save(&self) -> <$package as $crate::Package>::State {
                <$package as $crate::Package>::save(&self.0.borrow())
            }
        });
    };
    ($package:ty, $($interface:ident)::+, without config or state) => {
        $crate::component!(@export $package, $($interface)::+, {
            fn create() -> Result<$($interface)::+::Instance, String> {
                Self::wrap(<$package as $crate::Package>::new(Default::default()))
            }
        }, {
            fn restore() -> Result<$($interface)::+::Instance, String> {
                Self::wrap(<$package as $crate::Package>::restore(Default::default()))
            }

            fn save(&self) {}
        });
    };
    ($package:ty, $($interface:ident)::+, in $component:ty) => {
        $crate::component!(@implement $package, $($interface)::+, $component, {
            fn create(
                config: <$package as $crate::Package>::Config,
            ) -> Result<$($interface)::+::Instance, String> {
                Self::wrap(<$package as $crate::Package>::new(config))
            }
        }, {
            fn restore(
                state: <$package as $crate::Package>::State,
            ) -> Result<$($interface)::+::Instance, String> {
                Self::wrap(<$package as $crate::Package>::restore(state))
            }

            fn save(&self) -> <$package as $crate::Package>::State {
                <$package as $crate::Package>::save(&self.0.borrow())
            }
        });
    };
    (@export $package:ty, $($interface:ident)::+, { $($create:tt)* }, { $($state:tt)* }) => {
        struct Component;

        $crate::component!(@implement $package, $($interface)::+, Component, { $($create)* }, { $($state)* });

        export!(Component);
    };
    (@implement $package:ty, $($interface:ident)::+, $component:ty, { $($create:tt)* }, { $($state:tt)* }) => {
        pub(crate) struct Instance(::core::cell::RefCell<$package>);

        impl Instance {
            fn wrap(
                package: Result<$package, <$package as $crate::Package>::Error>,
            ) -> Result<$($interface)::+::Instance, String> {
                package
                    .map(|package| {
                        $($interface)::+::Instance::new(Self(::core::cell::RefCell::new(package)))
                    })
                    .map_err(|error| error.to_string())
            }
        }

        impl $($interface)::+::Guest for $component {
            type Instance = Instance;
        }

        impl $($interface)::+::GuestInstance for Instance {
            $($create)*

            $($state)*

            fn step(
                &self,
                message: <$package as $crate::Package>::Message,
            ) -> Result<Vec<<$package as $crate::Package>::Effect>, String> {
                <$package as $crate::Package>::step(&mut self.0.borrow_mut(), message)
                    .map_err(|error| error.to_string())
            }
        }
    };
}
